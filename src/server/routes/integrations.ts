import { assertMayContact } from '../domain/telemarketing'
import type { FastifyInstance } from 'fastify'
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { z } from 'zod'
import { db,q,inDemo } from '../db'
import { dirs,BACKUP_EXT } from '../config'
import { getSetting,publicSettings,setSettings } from '../settings'
import { audit,getDef,getRecord,can,createRecord,SYSTEM_CTX } from '../engine'
import { forbidden,bad,notFound,nowIso,safeJson,HttpError } from '../util'
import { assertNoHeaderInjection,idOf,need,safePublicBaseUrl,validateEmailRecipients } from './helpers'
import { COOKIE } from '../app'
import { CATALOG } from '../integrations/catalog'
import { testWebSearch } from '../integrations/web-search'
import { CONNECTOR_SECTIONS } from '../integrations/connectors'
import { verifySmtp,mailProvider,queueEmail } from '../mailer'
import { backupCloud,cloudPut,CLOUDS,cloudTest,refusedBy } from '../integrations/storage'
import { schemaSql,syncToSupabase,testSupabase,resetSupabaseCursors } from '../integrations/supabase'
import { testWhatsApp,sendWhatsApp,waConfigured,verifySignature,handleWebhook,normalizePhone } from '../integrations/whatsapp'
import { testLlm,PRESETS,aiConfigured } from '../ai/llm'
import { runAgent,chatWithAgent,decideAction,ensureAgents,latestBrief } from '../ai/agents'
import { AGENT_TEMPLATES } from '../ai/templates'
import { TOOLS } from '../ai/tools'
import { isToolAllowedForUser } from '../ai/policy'
import {
  canAccessCrmVault,
  canAccessDocumentTemplates,
  canOpenEmployeeRecords,
  canUseCompanySealDirectly,
  canViewEmployeeRecords,
  isAdminSwkUser,
  isOwnerSwkUser,
  isRestrictedStaffUser,
  RESTRICTED_HR_PII_ENTITIES,
} from '../staff-access'
import { assertSealOrSignatureAuthorized,hasApprovedSealUsage } from './seal-approvals'
import { buildEinvoiceXml,einvoiceReadiness,submitEinvoice } from '../integrations/einvoice'
import { buildWps } from '../integrations/wps'
import { closeYear,reopenYear,yearEndPreview } from '../integrations/yearend'
import { importLines,autoMatch } from '../integrations/bank'
import { renderPrintPdf,pdfAvailable } from '../integrations/pdf'
import { mergeDocCustomization,type DocumentCustomization } from '../../shared/document-customization'
import { cleanStudioHtml } from '../studio/sanitize'
import { logIntegration } from '../integrations/log'
import { LEAD_SOURCES,MODES } from '../../shared/entities/crm'
import { leadByPhone } from '../ai/tools'
import { openEnquiry } from '../domain/enquiries'
import { safeFetch,readBoundedText } from '../lib/net-guard'
import { livekitConfigured,testLiveKitConnection } from '../lib/livekit'
import { pbxConfigured,testPbxConnection } from '../integrations/pbx'
import {
  canSeeUnmaskedVaultMatch,
  getVaultLeadSecretsForServerMemory,
  isOpaqueVaultToken,
  logVaultLeadActivity,
  lookupVaultMatchByPhone,
  lookupVaultMatchByRef,
  resolveVaultTargetForUser,
  scrubLeadSecretsFromText,
  scrubUpstreamError,
  VAULT_REF_PREFIX,
} from '../domain/lead-vault'

export const same = (a: string, b: string) => { const x = Buffer.from(a), y = Buffer.from(b); return x.length === y.length && crypto.timingSafeEqual(x, y) }
const origin = () => safePublicBaseUrl()
const MAX_META_CHANGES_PER_REQUEST = 50

// In-process semaphore to prevent concurrent headless-browser PDF DoS
const PDF_MAX_CONCURRENT = 2
const PDF_MAX_QUEUED = 10
let pdfActive = 0
const pdfWaiters: Array<() => void> = []
async function withPdfSlot<T>(fn: () => Promise<T>): Promise<T> {
  if (pdfActive >= PDF_MAX_CONCURRENT) {
    if (pdfWaiters.length >= PDF_MAX_QUEUED) {
      throw new HttpError(503, 'PDF renderer is busy. Please retry shortly.')
    }
    await new Promise<void>(resolve => { pdfWaiters.push(resolve) })
  }
  pdfActive++
  try {
    return await fn()
  } finally {
    pdfActive--
    const next = pdfWaiters.shift()
    if (next) next()
  }
}

function parseBoolFlag(v: unknown): boolean | undefined {
  if (v === undefined || v === null) return undefined
  if (typeof v === 'boolean') return v
  const norm = String(v).trim().toLowerCase()
  if (norm === '1' || norm === 'true' || norm === 'yes') return true
  if (norm === '0' || norm === 'false' || norm === 'no' || norm === '') return false
  return false
}

async function backupNow(): Promise<{ name: string; store: string | null }> {
  const name = `SWK OS-${nowIso().replace(/[:.]/g, '-').slice(0, 19)}${BACKUP_EXT}`
  const p = path.join(dirs.backups, name)
  await db.backup(p)
  const cloud = backupCloud()
  if (cloud) try { await cloudPut(cloud, `backups/${name}`, fs.readFileSync(p)) } catch (e) { console.error('backup upload', e); throw refusedBy(cloud, 'The backup is on the server, but its copy', e) }
  return { name, store: cloud && CLOUDS[cloud] }
}

type LeadIn = { external_id?: string; name?: string; email?: string; phone?: string; message?: string; source?: string; interest?: string; consent?: boolean; /** Where it came from, for the enquiries list; the source otherwise. */ channel?: string; page?: string; partnerId?: number; visitorHash?: string }
/** Creates or updates a lead from any intake channel. The sender's id (or the whole body) is the event key, so retries are harmless. */
export function ingestLead(b: LeadIn): { duplicate: true; lead_id: number } | { duplicate: false; lead_id: number; created: boolean; enquiry_id: number } {
    const key = crypto.createHash('sha256').update(b.external_id ? `id:${b.source ?? ''}:${b.external_id}` : JSON.stringify(b)).digest('hex')
    const seen = q.get(`SELECT lead_id FROM lead_source_events WHERE event_key = ?`, key)
    if (seen) return { duplicate: true, lead_id: seen.lead_id }
    const phone = b.phone ? normalizePhone(b.phone) : ''
    const existing = (phone ? leadByPhone(phone) : null) ?? (b.email ? q.get(`SELECT id, lead_no, company FROM leads WHERE deleted_at IS NULL AND status NOT IN ('Converted','Unqualified') AND lower(email) = ? ORDER BY id DESC LIMIT 1`, b.email.toLowerCase()) : null)
    const source = LEAD_SOURCES.includes(b.source as string) ? (b.source as string) : 'Website'
    let leadId: number, created = false
    if (existing) {
      leadId = existing.id
      q.run(`INSERT INTO comments(entity, record_id, user_id, body, created_at) VALUES ('leads', ?, (SELECT MIN(id) FROM users), ?, ?)`, leadId, `New enquiry via ${source}: ${(b.message ?? '').slice(0, 500)}`, nowIso())
    } else {
      leadId = createRecord(getDef('leads'), { company: b.name || b.email || `+${phone}`, contact_name: b.name ?? null, email: b.email ?? null, phone: phone ? '+' + phone : null, source, status: 'New', interest: MODES.includes(b.interest as string) ? b.interest : null, marketing_consent: b.consent === true ? 'Opted in' : 'Unknown', notes: b.message ?? null }, SYSTEM_CTX).id
      created = true
    }
    q.run(`INSERT INTO lead_source_events (event_key, source, lead_id, new_lead, payload_json, received_at) VALUES (?,?,?,?,?,?)`, key, source, leadId, created ? 1 : 0, JSON.stringify(b), nowIso())
  const enquiryId = openEnquiry({ source: b.channel ?? (source === 'Website' ? 'Website form' : source), name: b.name, phone: phone ? '+' + phone : '', email: b.email, message: b.message, pageUrl: b.page, leadId, partnerId: b.partnerId, visitorHash: b.visitorHash })
  return { duplicate: false, lead_id: leadId, created, enquiry_id: enquiryId }
}

/** The company website (swkpropertiesuae.com) posts its own enquiry shape: contact, propertyContext, viewingSlot, consent. Flatten it to the intake shape; flat bodies pass through unchanged. */
export function fromWebsiteEnquiry(body: any): any {
  const c = body?.contact
  if (!c || typeof c !== 'object') return body ?? {}
  const clip = (v: unknown, n: number) => (typeof v === 'string' ? v.trim().slice(0, n) : '')
  const pc = body.propertyContext ?? {}, v = body.viewingSlot, ql = body.qualification
  const lines = [
    clip(body.message, 1200),
    pc.propertyRef && pc.propertyRef !== 'N/A' ? `Property: ${clip(pc.propertyTitle, 120)} (${clip(pc.propertyRef, 60)}), ${clip(pc.community, 80)}` : '',
    v?.date ? `Viewing requested: ${clip(v.date, 20)} ${clip(v.timeGst, 20)} (${clip(v.mode, 60)})` : '',
    ql ? `Qualification: ${Object.entries(ql).filter(([, x]) => x).map(([k, x]) => `${k}: ${clip(x, 60)}`).join(', ')}` : '',
    c.preferredContact ? `Preferred contact: ${clip(c.preferredContact, 30)}` : '',
    body.pageUrl ? `Page: ${clip(body.pageUrl, 200)}` : '',
  ].filter(Boolean)
  const email = clip(c.email, 160)
  return {
    external_id: clip(body.enquiryId, 120) || undefined, name: clip(c.name, 120) || undefined, email: /^\S+@\S+\.\S+$/.test(email) ? email : undefined,
    phone: clip(c.phone, 40) || undefined, message: lines.join('\n').slice(0, 2000) || undefined, source: 'Website', page: clip(body.pageUrl, 300) || undefined, interest: clip(body.context, 60) || undefined,
    consent: body.consent?.enquiryProcessing === true,
  }
}

export default async function (app: FastifyInstance) {
  const limit = { config: { rateLimit: { max: 300, timeWindow: '1 minute' } } }
  const pdfLimit = { config: { rateLimit: { max: 20, timeWindow: '1 minute' } } }
  const pdfEmailLimit = { config: { rateLimit: { max: 10, timeWindow: '1 minute' } } }

  // =================================================================== integrations catalogue
  app.get('/api/integrations', async (req) => {
    need(req, 'admin', 'view')
    const s = publicSettings()
    const base = origin()
    return {
      sections: CATALOG.filter(sec => !sec.adminOnly || isAdminSwkUser(req.user)).map(sec => ({ ...sec, values: Object.fromEntries(sec.fields.map(f => [f.key, s[f.key] ?? (f.type === 'bool' ? false : '')])), webhooks: sec.webhooks?.map(w => ({ ...w, url: w.secret ? (getSetting(w.key) ? base + w.path + '••••••••' : null) : base + w.path })) })),
      status: { mail: mailProvider(), storage: !!backupCloud(), whatsapp: waConfigured(), ai: aiConfigured(), pdf: pdfAvailable(), supabase: !!getSetting('supabase_url') && !!getSetting('supabase_service_key'), livekit: livekitConfigured(), pbx: pbxConfigured() },
      presets: PRESETS,
    }
  })
  app.get('/api/public/meta-leads', limit, async (req, reply) => {
    const qs = req.query as any, tok = String(getSetting('meta_verify_token') || '')
    if (qs['hub.mode'] === 'subscribe' && tok && same(tok, String(qs['hub.verify_token'] ?? ''))) return reply.type('text/plain').send(String(qs['hub.challenge'] ?? ''))
    return reply.status(403).send({ error: 'Forbidden' })
  })
  app.post('/api/public/meta-leads', limit, async (req, reply) => {
    if (!getSetting('meta_enabled')) return reply.status(404).send({ error: 'Not found' })
    const secret = String(getSetting('meta_app_secret') || '').trim()
    if (!secret) return reply.status(503).send({ error: 'Meta webhook secret not configured' })
    const sig = String(req.headers['x-hub-signature-256'] ?? ''), raw = (req as any).rawBody ?? JSON.stringify(req.body ?? {})
    if (!same('sha256=' + crypto.createHmac('sha256', secret).update(raw).digest('hex'), sig)) return reply.status(401).send({ error: 'Bad signature' })
    const token = String(getSetting('meta_page_token') || '')
    let created = 0, processed = 0
    for (const e of (req.body as any)?.entry ?? []) {
      for (const c of e.changes ?? []) {
        if (processed >= MAX_META_CHANGES_PER_REQUEST) break
        const id = c?.value?.leadgen_id; if (c?.field !== 'leadgen' || !id || !token) continue
        processed++
        try {
          const r = await safeFetch(`https://graph.facebook.com/v19.0/${encodeURIComponent(String(id))}?access_token=${encodeURIComponent(token)}`, {
            allowedHostSuffixes: ['graph.facebook.com'],
            timeoutMs: 10_000,
            label: 'Meta Graph API',
          })
          if (!r.ok) { logIntegration('meta', 'lead', false, `Graph ${r.status} for lead ${id}`); continue }
          const bodyText = await readBoundedText(r, 256 * 1024)
          const parsed = safeJson<any>(bodyText, {})
          const f = Object.fromEntries((parsed.field_data ?? []).map((x: any) => [x.name, x.values?.[0]]))
          const out = ingestLead({ external_id: String(id), name: f.full_name || [f.first_name, f.last_name].filter(Boolean).join(' ') || undefined, email: f.email, phone: f.phone_number || f.phone, source: 'Other', channel: 'Facebook & Instagram ad', message: `Meta Lead Ad ${c.value.form_id ?? ''}`.trim() })
          if (!out.duplicate && out.created) created++
        } catch (err: any) { logIntegration('meta', 'lead', false, String(err?.message ?? err).slice(0, 200)) }
      }
      if (processed >= MAX_META_CHANGES_PER_REQUEST) break
    }
    return { ok: true, created }
  })
  app.post('/api/integrations/:key/test', async (req) => {
    need(req, 'admin', 'edit')
    const k = (req.params as any).key
    if (CATALOG.find(x => x.key === k)?.adminOnly && !isAdminSwkUser(req.user)) throw bad('No test available for this integration')
    const conn = CONNECTOR_SECTIONS.find(x => x.key === k)
    if (conn) {
      const missing = conn.fields.filter(f => f.type !== 'bool' && !String(getSetting(f.key) ?? '').trim() && !/^(dubizzle|outlook|gcal|meta_verify)/.test(f.key) || false).map(f => f.label)
      const enabled = conn.fields.some(f => f.type === 'bool' && getSetting(f.key))
      return { ok: enabled && !missing.length, message: !enabled ? 'Not enabled yet' : missing.length ? `Still needed: ${missing.join(', ')}` : 'Credentials saved. Live exchange starts when the partner confirms access.' }
    }
    const r = k === 'mail' ? await verifySmtp() : k === 'storage' ? await cloudTest() : k === 'supabase' ? await testSupabase() : k === 'whatsapp' ? await testWhatsApp() : k === 'ai' ? await testLlm() : k === 'livekit' ? await testLiveKitConnection() : k === 'pbx' ? await testPbxConnection() : k === 'web_search' ? await testWebSearch() : null
    if (!r) throw bad('No test available for this integration')
    logIntegration(k, 'test', !!(r as any).ok, `Connection test: ${(r as any).ok ? 'OK' : (r as any).error}`)
    return r
  })
  app.post('/api/integrations/webhook-secret/:which', async (req) => {
    need(req, 'admin', 'edit')
    const which = (req.params as any).which
    const key = which === 'tracking' ? 'tracking_webhook_secret' : which === 'bank' ? 'bank_webhook_secret' : which === 'voice' ? 'voice_secret' : which === 'lead' ? 'lead_webhook_secret' : which === 'pbx' ? 'pbx_webhook_secret' : null
    if (!key) throw bad('Unknown webhook')
    const secret = crypto.randomBytes(20).toString('hex')
    setSettings({ [key]: secret })
    audit(req.ctx, getDef('branches'), 0, 'settings', { [key]: ['***', '***'] }, 'Webhook secret regenerated')
    return { url: `${origin()}/api/public/${which}/${secret}`, note: which === 'voice' ? 'Copy this base URL now – it is not shown again. Your voice platform calls <base>/greeting, <base>/turn and <base>/end.' : 'Copy this URL now – it is not shown again.' }
  })
  app.get('/api/integrations/supabase/schema.sql', async (req, reply) => { need(req, 'admin', 'view'); reply.header('content-type', 'text/plain; charset=utf-8').header('x-content-type-options', 'nosniff').header('content-disposition', 'attachment; filename="SWK OS supabase schema.sql"'); return schemaSql() })
  app.post('/api/integrations/supabase/sync', async (req) => { need(req, 'admin', 'edit'); if (inDemo()) throw bad('External sync is disabled in the demo workspace'); const b = (req.body ?? {}) as any; if (b.full) resetSupabaseCursors(); return syncToSupabase() })
  app.post('/api/integrations/backup-r2', async (req) => {
    if (!isOwnerSwkUser(req.user)) throw forbidden('Only the Owner can make a database backup.')
    need(req, 'admin', 'edit')
    if (inDemo()) throw bad('Backups are disabled in the demo workspace')
    const { name, store } = await backupNow()
    audit(req.ctx, getDef('branches'), 0, 'backup', { file: [null, name] }, name)
    return { name, store }
  })

  // =================================================================== public webhooks
  app.get('/api/public/whatsapp', limit, async (req, reply) => {
    const s = req.query as any
    if (s['hub.mode'] === 'subscribe' && getSetting('wa_verify_token') && same(String(s['hub.verify_token'] ?? ''), String(getSetting('wa_verify_token')))) return reply.type('text/plain').send(String(s['hub.challenge'] ?? ''))
    return reply.status(403).send('forbidden')
  })
  app.post('/api/public/whatsapp', limit, async (req, reply) => {
    const raw = (req as any).rawBody as string | undefined
    if (!verifySignature(raw ?? JSON.stringify(req.body), req.headers['x-hub-signature-256'] as string | undefined)) return reply.status(401).send({ error: 'bad signature' })
    reply.send({ ok: true })
    void handleWebhook(req.body).catch(e => logIntegration('whatsapp', 'webhook', false, String(e?.message ?? e)))
  })
  app.post('/api/public/bank/:secret', limit, async (req, reply) => {
    const secret = String(getSetting('bank_webhook_secret') || '')
    if (!secret || !same(secret, String((req.params as any).secret))) return reply.status(404).send({ error: 'Not found' })
    const b = z.object({ iban: z.string().optional(), bank_account_id: z.number().optional(), transactions: z.array(z.object({ date: z.string(), description: z.string().optional(), reference: z.string().optional(), amount: z.number().optional(), debit: z.number().optional(), credit: z.number().optional() })).max(2000) }).parse(req.body)
    const acct = b.bank_account_id ?? q.val<number>(`SELECT id FROM bank_accounts WHERE replace(iban,' ','') = ? AND deleted_at IS NULL`, (b.iban ?? '').replace(/\s/g, ''))
    if (!acct) return reply.status(422).send({ error: 'Bank account not found for that IBAN' })
    return importLines(acct, b.transactions.map(t => ({ date: t.date.slice(0, 10), description: t.description ?? '(bank feed)', reference: t.reference ?? '', debit: t.debit ?? (t.amount && t.amount < 0 ? -t.amount : 0), credit: t.credit ?? (t.amount && t.amount > 0 ? t.amount : 0) })), 'feed')
  })

  // Website / landing-page / portal-forwarder lead intake. The sender's own id (or, failing that, the whole body) is the event key,
  // so a retried delivery returns the same lead; a different enquiry from a known phone or email is added to that open lead as a comment.
  app.post('/api/public/lead/:secret', limit, async (req, reply) => {
    const secret = String(getSetting('lead_webhook_secret') || '')
    if (!secret || !same(secret, String((req.params as any).secret))) return reply.status(404).send({ error: 'Not found' })
    const b = z.object({
      external_id: z.string().max(120).optional(), name: z.string().max(120).optional(), email: z.string().email().max(160).optional(),
      phone: z.string().max(40).optional(), message: z.string().max(2000).optional(), source: z.string().max(60).optional(),
      interest: z.string().max(60).optional(), consent: z.boolean().optional(), page: z.string().max(300).optional(),
    }).refine(v => v.email || v.phone, 'Send an email or a phone number').parse(fromWebsiteEnquiry(req.body))
    const r = ingestLead(b)
    if (r.duplicate) return { ok: true, lead_id: r.lead_id, duplicate_delivery: true }
    return reply.status(r.created ? 201 : 200).send({ ok: true, lead_id: r.lead_id, new_lead: r.created })
  })

  // =================================================================== finance
  app.get('/api/finance/year-end/:year', async (req) => { need(req, 'finance', 'view'); return yearEndPreview(Number((req.params as any).year), (req.query as any).entity ? Number((req.query as any).entity) : null) })
  app.post('/api/finance/year-end/close', async (req) => { need(req, 'finance', 'approve'); const b = z.object({ year: z.number().int(), entity: z.number().int().nullable().optional(), lock: z.boolean().optional() }).parse(req.body); return closeYear(b.year, req.ctx, { entityId: b.entity ?? null, lock: b.lock }) })
  app.post('/api/finance/year-end/:id/reopen', async (req) => { need(req, 'finance', 'approve'); return reopenYear(idOf((req.params as any).id), req.ctx) })

  app.post('/api/finance/bank/auto-match', async (req) => { need(req, 'finance', 'edit'); return { matched: autoMatch((req.body as any)?.bank_account_id) } })

  // UAE e-invoicing mandate: steps done, deadlines and days left.
  app.get('/api/einvoice/readiness', async (req) => { need(req, 'finance', 'view'); return einvoiceReadiness() })

  app.get('/api/invoices/:id/einvoice.xml', async (req, reply) => {
    const id = idOf((req.params as any).id); getRecord(getDef('invoices'), id, req.ctx, { children: false }); need(req, 'finance', 'export')
    const { xml, filename } = buildEinvoiceXml(id)
    const safeName = String(filename || `einvoice-${id}.xml`).replace(/["\r\n\\]/g, '_')
    reply.header('content-type', 'application/xml; charset=utf-8').header('x-content-type-options', 'nosniff').header('content-disposition', `attachment; filename="${safeName}"`); return xml
  })
  app.post('/api/invoices/:id/einvoice/submit', async (req) => { need(req, 'finance', 'edit'); const id = idOf((req.params as any).id); getRecord(getDef('invoices'), id, req.ctx, { children: false }); return submitEinvoice(id) })

  // =================================================================== HR – WPS
  const requireHrWps = (req: any) => {
    if (!canViewEmployeeRecords(req.user)) {
      throw forbidden('WPS salary files are restricted to Owner, Admin, Operations Manager, and HR.')
    }
  }
  app.get('/api/hr/wps/:period', async (req) => { need(req, 'hr', 'view'); requireHrWps(req); const r = buildWps((req.params as any).period, { includeDrafts: (req.query as any).drafts === '1' }); return { ...r, content: undefined } })
  app.post('/api/hr/wps/:period/generate', async (req) => {
    need(req, 'hr', 'approve')
    requireHrWps(req)
    const r = buildWps((req.params as any).period, { save: true, entityId: (req.body as any)?.entity ?? null })
    if (!r.ok) throw bad('Fix the listed problems first', r)
    audit(req.ctx, getDef('wps_batches'), r.batch_id!, 'wps-generated', { file: [null, r.file_name] }, r.file_name)
    return { ...r, content: undefined }
  })
  app.get('/api/hr/wps/batches/:id/download', async (req, reply) => {
    need(req, 'hr', 'export')
    requireHrWps(req)
    const b = q.get(`SELECT file_name, content FROM wps_batches WHERE id = ? AND deleted_at IS NULL`, idOf((req.params as any).id))
    if (!b) throw notFound('File not found')
    const safeName = String(b.file_name || 'wps.sif').replace(/["\r\n\\]/g, '_')
    reply.header('content-type', 'text/plain; charset=utf-8').header('x-content-type-options', 'nosniff').header('content-disposition', `attachment; filename="${safeName}"`); return safeJson<string>(b.content, '')
  })

  // =================================================================== PDF rendering
  app.get('/api/pdf/status', async () => ({ available: pdfAvailable() }))
  const assertPdfEntityAccess = (req: any, def: ReturnType<typeof getDef>) => {
    if (def.child) throw forbidden('PDF rendering is not available for child entities')
    if (def.key === 'doc_templates' && !canAccessDocumentTemplates(req.user)) {
      throw forbidden('Document templates are restricted to Owner, Admin, Operations Manager, HR, and Office Admin.')
    }
    if (RESTRICTED_HR_PII_ENTITIES.has(def.key) && !canViewEmployeeRecords(req.user)) {
      throw forbidden('Employee and HR records are restricted to Owner, Admin, Operations Manager, and HR.')
    }
  }
  function sanitizeCustomization(raw: unknown, allowCustomBody: boolean): DocumentCustomization | undefined {
    if (!raw || typeof raw !== 'object') return undefined
    const norm = mergeDocCustomization(raw as any)
    if (norm.customBodyHtml !== undefined) {
      norm.customBodyHtml = allowCustomBody ? cleanStudioHtml(norm.customBodyHtml) : undefined
    }
    return norm
  }

  /** Render one record's print view to PDF with the caller's own session; studio documents carry their own page settings. */
  const renderRecordPdf = async (
    req: any,
    def: ReturnType<typeof getDef>,
    rec: any,
    rawSeal?: unknown,
    rawSig?: unknown,
    extra?: { customization?: unknown; from?: string; to?: string },
  ) => {
    const rawCookie = req.cookies?.[COOKIE]
    const clientHeader = String(req.headers['x-swk-client'] || '').trim().toLowerCase()
    const mobileSession =
      clientHeader === 'mobile' && typeof req.headers['x-swk-session'] === 'string'
        ? req.headers['x-swk-session'].trim()
        : ''
    const nativeBearer =
      clientHeader === 'native' && typeof req.headers.authorization === 'string' && req.headers.authorization.startsWith('Bearer ')
        ? req.headers.authorization.slice(7).trim()
        : ''
    const sid = rawCookie || mobileSession || nativeBearer
    if (!req.user || !sid) throw forbidden('PDF generation requires a signed-in user session')

    const explicitSeal = parseBoolFlag(rawSeal)
    const explicitSig = parseBoolFlag(rawSig)
    const sourceType = def.key === 'studio_documents' ? 'studio' : 'print'
    let effectiveSeal = false
    let effectiveSig = false

    if (explicitSeal === true || explicitSig === true) {
      assertSealOrSignatureAuthorized(req.user, {
        sourceType,
        sourceId: rec.id,
        sourceEntity: def.key,
        needSeal: explicitSeal === true,
        needSignature: explicitSig === true,
        allowDemoBypass: true,
      })
      effectiveSeal = explicitSeal === true
      effectiveSig = explicitSig === true
    } else if (explicitSeal === undefined && Boolean(getSetting('document_seal_default'))) {
      // Only honor default seal when caller is authorized (or holds an exact approved seal request); otherwise force seal=0.
      const allowedDefaultSeal =
        !req.user.party_id &&
        (canUseCompanySealDirectly(req.user) ||
          (inDemo() && String(req.user.email || '').trim().toLowerCase() === 'demo@swkpropertiesuae.com') ||
          hasApprovedSealUsage(req.user.id, sourceType, rec.id, true, false, { sourceEntity: def.key }))
      effectiveSeal = allowedDefaultSeal
    }

    const canMutateSealedBody = !(effectiveSeal || effectiveSig) || canUseCompanySealDirectly(req.user) || inDemo()
    const customization = sanitizeCustomization(extra?.customization, canMutateSealedBody)

    const params = new URLSearchParams()
    params.set('seal', effectiveSeal ? '1' : '0')
    params.set('sig', effectiveSig ? '1' : '0')
    if (extra?.from && /^\d{4}-\d{2}-\d{2}$/.test(extra.from)) params.set('from', extra.from)
    if (extra?.to && /^\d{4}-\d{2}-\d{2}$/.test(extra.to)) params.set('to', extra.to)
    const qStr = `?${params.toString()}`
    // Studio documents choose their own page orientation, footer line and page numbering.
    const opts = def.key === 'studio_documents'
      ? { landscape: rec.orientation === 'Landscape', pageNumbers: rec.page_numbers !== false && rec.page_numbers !== 0, footerText: String(rec.footer_text ?? ''), customization }
      : { customization }
    return withPdfSlot(() => renderPrintPdf(`/print/${def.key}/${rec.id}${qStr}`, { name: COOKIE, value: sid }, opts))
  }
  app.get('/api/pdf/:entity/:id', pdfLimit, async (req, reply) => {
    const p = req.params as any, qs = req.query as any
    const def = getDef(p.entity)
    assertPdfEntityAccess(req, def)
    const rec = getRecord(def, idOf(p.id), req.ctx, { children: false })
    const buf = await renderRecordPdf(
      req,
      def,
      rec,
      qs.seal !== undefined ? String(qs.seal) : undefined,
      qs.sig !== undefined ? String(qs.sig) : undefined,
      { from: typeof qs.from === 'string' ? qs.from : undefined, to: typeof qs.to === 'string' ? qs.to : undefined },
    )
    const disp = qs.download === '1' ? 'attachment' : 'inline'
    reply
      .header('content-type', 'application/pdf')
      .header('x-content-type-options', 'nosniff')
      .header('content-disposition', `${disp}; filename="${def.key}-${rec.id}.pdf"`)
    return buf
  })
  app.post('/api/pdf/:entity/:id', pdfLimit, async (req, reply) => {
    const p = req.params as any
    const def = getDef(p.entity)
    assertPdfEntityAccess(req, def)
    const rec = getRecord(def, idOf(p.id), req.ctx, { children: false })
    const b = z.object({
      seal: z.union([z.boolean(), z.string()]).optional(),
      sig: z.union([z.boolean(), z.string()]).optional(),
      download: z.union([z.boolean(), z.string()]).optional(),
      from: z.string().max(20).optional(),
      to: z.string().max(20).optional(),
      customization: z.record(z.string(), z.unknown()).optional(),
    }).parse(req.body ?? {})
    const buf = await renderRecordPdf(req, def, rec, b.seal, b.sig, {
      customization: b.customization,
      from: b.from,
      to: b.to,
    })
    const disp = b.download === false || b.download === '0' ? 'inline' : 'attachment'
    reply
      .header('content-type', 'application/pdf')
      .header('x-content-type-options', 'nosniff')
      .header('content-disposition', `${disp}; filename="${def.key}-${rec.id}.pdf"`)
    return buf
  })
  app.post('/api/pdf/:entity/:id/email', pdfEmailLimit, async (req) => {
    if (inDemo()) throw bad('Sending emails is disabled in the demo workspace')
    if (req.user?.party_id) throw forbidden('Portal users cannot send company emails')
    if (isRestrictedStaffUser(req.user)) throw forbidden('Restricted staff accounts cannot send external record emails')
    if (!can(req.user, 'crm', 'create') && !can(req.user, 'finance', 'create') && !can(req.user, 'admin', 'create')) {
      throw forbidden('You do not have permission to email record PDFs')
    }
    const p = req.params as any
    const def = getDef(p.entity)
    assertPdfEntityAccess(req, def)
    const rec = getRecord(def, idOf(p.id), req.ctx, { children: false })
    const b = z.object({
      from: z.string().max(200).optional(),
      to: z.string().trim().min(3).max(500),
      cc: z.string().max(500).optional(),
      subject: z.string().trim().min(1).max(300),
      body: z.string().max(20000),
      seal: z.union([z.boolean(), z.string()]).optional(),
      sig: z.union([z.boolean(), z.string()]).optional(),
      from_date: z.string().max(20).optional(),
      to_date: z.string().max(20).optional(),
      customization: z.record(z.string(), z.unknown()).optional(),
    }).parse(req.body ?? {})
    const to = validateEmailRecipients(b.to, 10, 'to')
    const cc = b.cc?.trim() ? validateEmailRecipients(b.cc, 10, 'cc') : undefined
    const subject = assertNoHeaderInjection(b.subject, 'subject')
    const from = b.from?.trim() ? assertNoHeaderInjection(b.from, 'from') : undefined
    const buf = await renderRecordPdf(req, def, rec, b.seal, b.sig, {
      customization: b.customization,
      from: b.from_date,
      to: b.to_date,
    })
    const id = queueEmail({
      from,
      to,
      cc,
      subject,
      body: b.body,
      link_entity: def.key,
      link_id: rec.id,
      userId: req.user!.id,
      attachments: [{ filename: `${def.key}-${rec.id}.pdf`, contentBase64: buf.toString('base64'), contentType: 'application/pdf' }],
    })
    return { ok: true, id }
  })

  // =================================================================== WhatsApp inbox (Hardened for Leads Vault Zero-Leak)
  app.get('/api/whatsapp/threads', async (req) => {
    need(req, 'crm', 'view')
    const uid = req.user!.id
    const rows = q.all(`SELECT m.wa_id, m.contact_name, m.party_id, p.name AS party_name, m.direction, m.body, m.at FROM whatsapp_messages m LEFT JOIN parties p ON p.id = m.party_id WHERE m.deleted_at IS NULL AND m.id IN (SELECT MAX(id) FROM whatsapp_messages WHERE deleted_at IS NULL GROUP BY wa_id) ORDER BY m.id DESC LIMIT 100`)
    const threads: any[] = []
    for (const r of rows) {
      const vaultMatch = lookupVaultMatchByPhone(r.wa_id)
      if (!vaultMatch) {
        threads.push({
          wa_id: r.wa_id,
          name: r.contact_name || r.party_name || '',
          party: r.party_name || '',
          direction: r.direction,
          last: r.body,
          at: r.at,
          is_vault_masked: false,
        })
        continue
      }
      const allowUnmasked = canSeeUnmaskedVaultMatch(req.user, vaultMatch)
      if (!allowUnmasked && vaultMatch.assigned_user_id !== uid) {
        // Hide unassigned Vault Lead threads completely from non-custodians
        continue
      }
      const secrets = vaultMatch.kind === 'inside_vault_lead' ? getVaultLeadSecretsForServerMemory(vaultMatch.id) : null
      threads.push({
        wa_id: `${VAULT_REF_PREFIX}${vaultMatch.vault_ref}`,
        name: `Vault Lead ${vaultMatch.vault_ref}`,
        party: '',
        direction: r.direction,
        last: allowUnmasked ? r.body : scrubLeadSecretsFromText(r.body, secrets),
        at: r.at,
        is_vault_masked: true,
        vault_lead_id: vaultMatch.kind === 'inside_vault_lead' ? vaultMatch.id : null,
        vault_ref: vaultMatch.vault_ref,
      })
    }
    return {
      configured: waConfigured(),
      webhook: `${origin()}/api/public/whatsapp`,
      threads,
    }
  })
  app.get('/api/whatsapp/thread/:waId', async (req) => {
    need(req, 'crm', 'view')
    const uid = req.user!.id
    const rawWaId = String((req.params as any).waId ?? '').trim()

    if (isOpaqueVaultToken(rawWaId)) {
      const match = lookupVaultMatchByRef(rawWaId)
      if (!match) return []
      const allowUnmasked = canSeeUnmaskedVaultMatch(req.user, match)
      if (!allowUnmasked && match.assigned_user_id !== uid) {
        throw forbidden('This Vault Lead WhatsApp thread is not shared with your account.')
      }
      const token = `${VAULT_REF_PREFIX}${match.vault_ref}`
      const secrets = match.kind === 'inside_vault_lead' ? getVaultLeadSecretsForServerMemory(match.id) : null
      const rows = q.all(
        `SELECT id, direction, body, status, origin, error, at FROM whatsapp_messages WHERE wa_id = ? AND deleted_at IS NULL ORDER BY id ASC LIMIT 200`,
        token,
      )
      return rows.map((m: any) => ({
        ...m,
        body: allowUnmasked ? m.body : scrubLeadSecretsFromText(m.body, secrets),
        error: m.error ? scrubUpstreamError(m.error) : m.error,
      }))
    }

    const waId = normalizePhone(rawWaId)
    const vaultMatch = lookupVaultMatchByPhone(waId)
    if (vaultMatch && !canSeeUnmaskedVaultMatch(req.user, vaultMatch)) {
      throw forbidden('This number is protected in Leads Vault. Access assigned conversations via Leads Vault.')
    }
    return q.all(`SELECT id, direction, body, status, origin, error, at FROM whatsapp_messages WHERE wa_id = ? AND deleted_at IS NULL ORDER BY id ASC LIMIT 200`, waId)
  })
  app.post('/api/whatsapp/send', async (req) => {
    need(req, 'crm', 'edit')
    const b = z.object({ to: z.string().min(5).max(80), text: z.string().min(1).max(4096) }).parse(req.body)

    if (isOpaqueVaultToken(b.to)) {
      const { lead, phoneDigits } = resolveVaultTargetForUser(req.user!, b.to)
      assertMayContact(phoneDigits)
      const res = await sendWhatsApp(phoneDigits, b.text, {
        origin: `${VAULT_REF_PREFIX}${lead.vault_ref}`,
        vaultMask: { vaultRef: lead.vault_ref, vaultLeadId: lead.id },
      })
      logVaultLeadActivity(lead.id, req.user!, 'whatsapp', res.ok ? 'Sent' : 'Failed', `Blind WhatsApp message via inbox (${b.text.length} chars)`)
      return res
    }

    const vaultMatch = lookupVaultMatchByPhone(b.to)
    if (vaultMatch && !canSeeUnmaskedVaultMatch(req.user, vaultMatch)) {
      throw forbidden('This number is protected in Leads Vault. Send messages through your shared Vault Lead card.')
    }
    return sendWhatsApp(b.to, b.text, {
      origin: req.user!.name,
      vaultMask: vaultMatch?.kind === 'inside_vault_lead' ? { vaultRef: vaultMatch.vault_ref, vaultLeadId: vaultMatch.id } : null,
    })
  })

  // =================================================================== AI employees
  app.get('/api/ai/status', async (req) => {
    need(req, 'ai', 'view')
    ensureAgents()
    const agents = q.all(`SELECT id, name, title, avatar, active, schedule, run_hour, autonomy, deliver_to, last_run_at, last_status, role_key, instructions, tools FROM ai_agents WHERE deleted_at IS NULL ORDER BY id`).map(a => ({ ...a, active: !!a.active }))
    const pending = q.val<number>(`SELECT COUNT(*) FROM ai_actions WHERE status = 'Pending' AND deleted_at IS NULL`) ?? 0
    return {
      configured: aiConfigured(),
      pending,
      agents,
      templates: AGENT_TEMPLATES.map(t => ({ key: t.key, name: t.name, title: t.title, avatar: t.avatar, blurb: (t as any).blurb ?? t.description })),
      tools: TOOLS.filter(t => isToolAllowedForUser(req.user, t.name)).map(t => ({ name: t.name, risk: t.risk, description: t.description })),
    }
  })
  app.get('/api/ai/brief', async (req) => {
    need(req, 'ai', 'view')
    if (!canAccessCrmVault(req.user) && !(inDemo() && req.user?.email?.toLowerCase() === 'demo@swkpropertiesuae.com')) {
      throw forbidden('Executive AI brief is restricted to Owner, Admin, and Operations Manager.')
    }
    return latestBrief()
  })
  app.post('/api/ai/chat', async (req) => {
    need(req, 'ai', 'view')
    const b = z.object({ agent_id: z.number().int().positive(), message: z.string().min(1).max(4000), history: z.array(z.object({ role: z.enum(['user', 'assistant']), content: z.string() })).optional() }).parse(req.body)
    const reply = await chatWithAgent(b.agent_id, b.message, { channel: 'chat', history: b.history }, req.user!)
    return { reply }
  })
  app.post('/api/ai/agents/:id/run', async (req) => {
    if (!canOpenEmployeeRecords(req.user)) throw forbidden('Only Owner and Admin can run AI agents manually.')
    need(req, 'ai', 'edit')
    const id = idOf((req.params as any).id)
    const task = (req.body as any)?.task ? String((req.body as any).task) : undefined
    return runAgent(id, task, 'manual', req.user!)
  })
  app.post('/api/ai/agents/hire', async (req) => {
    if (!canOpenEmployeeRecords(req.user)) throw forbidden('Only Owner and Admin can hire AI agents.')
    need(req, 'ai', 'create')
    const { template } = z.object({ template: z.string().min(1) }).parse(req.body)
    const t = AGENT_TEMPLATES.find(x => x.key === template)
    if (!t) throw bad('Unknown template')
    return createRecord(getDef('ai_agents'), { name: t.name, title: t.title, avatar: t.avatar, instructions: t.instructions, autonomy: t.autonomy, schedule: t.schedule, run_hour: t.run_hour, deliver_to: t.deliver_to, tools: t.tools, active: false, role_key: t.key }, req.ctx)
  })
  app.post('/api/ai/actions/:id/:decision', async (req) => {
    need(req, 'ai', 'approve')
    const id = idOf((req.params as any).id)
    const dec = String((req.params as any).decision)
    if (dec !== 'approve' && dec !== 'reject') throw bad('Invalid decision')
    return decideAction(id, dec === 'approve', req.user!.id)
  })
}
