import type { FastifyInstance } from 'fastify'
import crypto from 'node:crypto'
import { q, tx } from '../db'
import { bad,nowIso,fromCents, todayStr } from '../util'
import { publicSettings } from '../settings'
import { z } from 'zod'
import { createRecord,getDef,patchRecord,SYSTEM_CTX } from '../engine'
import { idOf,isSafeHttpUrl,need,safePublicBaseUrl } from './helpers'
import { accountThread, accountWrites } from '../domain/enquiries'
import { sendDraft,hashToken } from '../domain/followups'
import { corporateFooterDetails } from '../../shared/corporate-footer'

const esc = (v: any) => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!))
const money = (cents: number) => 'AED ' + Math.round(fromCents(cents)).toLocaleString('en-US')

const page = (title: string, inner: string, opts?: { toolbar?: string }) => {
  const c = corporateFooterDetails(publicSettings())
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<link rel="icon" type="image/svg+xml" href="/favicon.svg?v=swk-brand-v10">
<link rel="icon" type="image/png" sizes="32x32" href="/favicon-32.png?v=swk-brand-v10">
<title>${esc(title)} — ${esc(c.name)}</title>
<style>
  @page { size: A4; margin: 0; }
  * { box-sizing: border-box; }
  body { margin: 0; padding: 20px 16px 40px; background: #edf1f5; color: #1a202c; font: 14px/1.55 'Lato', 'Segoe UI', system-ui, -apple-system, sans-serif; }
  .toolbar { max-width: 820px; margin: 0 auto 14px; background: #0A192F; color: #fff; border-radius: 12px; padding: 10px 14px; display: flex; flex-wrap: wrap; align-items: center; gap: 8px; font-size: 12px; }
  .toolbar button, .toolbar label { display: inline-flex; align-items: center; gap: 5px; background: rgba(255,255,255,0.12); color: #fff; border: 1px solid rgba(255,255,255,0.22); border-radius: 8px; padding: 5px 10px; font-size: 12px; cursor: pointer; font-weight: 600; }
  .toolbar button.primary { background: #144272; border-color: #4f88b1; }
  .sheet { position: relative; max-width: 820px; min-height: 1080px; margin: 0 auto; background: #fff; box-shadow: 0 12px 36px rgba(10, 25, 47,0.12); display: flex; flex-direction: column; overflow: hidden; }
  .wm { position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; pointer-events: none; z-index: 0; }
  .wm img { width: 320px; opacity: 1; }
  .bar-top, .bar-bot { width: 100%; display: block; position: relative; z-index: 2; }
  .lh-head { position: relative; z-index: 2; display: flex; justify-content: space-between; align-items: center; gap: 16px; padding: 18px 42px 10px; }
  .lh-logo { height: 68px; width: auto; object-fit: contain; }
  .lh-hq { text-align: right; font-size: 11px; line-height: 1.4; color: #4a5568; }
  .lh-hq strong { display: block; font-size: 12.5px; color: #0A192F; letter-spacing: 0.04em; }
  .lh-hq .web { color: #144272; font-weight: 700; }
  .lh-div { width: calc(100% - 84px); margin: 0 42px; display: block; position: relative; z-index: 2; }
  .content { position: relative; z-index: 2; flex: 1; padding: 20px 42px 24px; }
  h1 { font-size: 20px; margin: 0 0 8px; color: #0A192F; letter-spacing: 0.01em; }
  .subject { border-left: 3.5px solid #144272; background: #f4f7fa; padding: 9px 14px; margin: 10px 0 16px; font-size: 13px; color: #0A192F; font-weight: 600; }
  table { width: 100%; border-collapse: collapse; margin-top: 12px; font-size: 12.5px; }
  th { background: #0A192F; color: #fff; font-weight: 700; text-transform: uppercase; letter-spacing: 0.04em; font-size: 10.5px; padding: 8px 10px; text-align: left; }
  td { padding: 9px 10px; border-bottom: 1px solid #d5e3ee; vertical-align: top; }
  tr:nth-child(even) td { background: #f8fafc; }
  a { color: #144272; font-weight: 600; }
  pre { white-space: pre-wrap; background: #f4f7fa; border-left: 3px solid #144272; padding: 14px 16px; border-radius: 4px; font-family: inherit; }
  form button { background: #0A192F; color: #fff; border: 0; border-radius: 8px; padding: 11px 18px; font-size: 14px; font-weight: 700; cursor: pointer; }
  form button.ghost { background: #edf1f5; color: #0A192F; margin-left: 8px; }
  input[type=text], input:not([type=checkbox]) { padding: 10px; border: 1px solid #b4c0cc; border-radius: 8px; width: 100%; margin: 6px 0 14px; font-size: 14px; }
  .lh-foot { position: relative; z-index: 2; padding: 0 42px 12px; }
  .lh-fdiv { width: 100%; display: block; margin-bottom: 8px; }
  .lh-fgrid { display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 10px; font-size: 9.5px; line-height: 1.4; color: #4a5568; }
  .lh-fgrid strong { display: block; font-size: 8.5px; letter-spacing: 0.06em; color: #0A192F; margin-bottom: 2px; }
  .lh-fgrid .c { text-align: center; }
  .lh-fgrid .r { text-align: right; }
  .lh-fgrid .web { color: #144272; font-weight: 700; }
  .row-toggle { font-size: 11px; padding: 2px 7px; border-radius: 6px; border: 1px solid #d5e3ee; background: #fff; color: #144272; cursor: pointer; }
  .is-hidden { display: none !important; }
  body.edit-mode [data-editable] { outline: 1px dashed rgba(20, 66, 114,0.45); outline-offset: 2px; border-radius: 3px; }
  body.final-preview .edit-only { display: none !important; }
  @media print {
    body { background: #fff; padding: 0; }
    .toolbar, .edit-only { display: none !important; }
    .sheet { box-shadow: none; max-width: none; min-height: 297mm; }
  }
</style>
</head>
<body>
${opts?.toolbar ?? ''}
<div class="sheet">
  <div class="wm" data-part="watermark"><img src="/brand/letterhead/watermark.png?v=swk-brand-v10" alt=""></div>
  <img class="bar-top" data-part="topbar" src="/brand/letterhead/top-bar.png?v=swk-brand-v10" alt="">
  <header class="lh-head" data-part="header">
    <img class="lh-logo" src="/brand/letterhead/logo-cropped.png?v=swk-brand-v10" alt="${esc(c.name)}">
    <div class="lh-hq" data-editable>
      <strong>${esc(c.name.toUpperCase())}</strong>
      <div>${esc(c.addressLine1)}</div>
      ${c.addressLine2 ? `<div>${esc(c.addressLine2)}</div>` : ''}
      <div class="web">${esc(c.primaryWebsite)}</div>
    </div>
  </header>
  <img class="lh-div" data-part="header" src="/brand/letterhead/header-divider.png?v=swk-brand-v10" alt="">
  <main class="content">${inner}</main>
  <footer class="lh-foot" data-part="footer">
    <img class="lh-fdiv" src="/brand/letterhead/footer-divider.png?v=swk-brand-v10" alt="">
    <div class="lh-fgrid">
      <div><strong>HEADQUARTERS</strong>${esc(c.addressLine1)}${c.addressLine2 ? `<br>${esc(c.addressLine2)}` : ''}</div>
      <div class="c"><strong>DIRECT CONTACT: ${esc(c.contact.toUpperCase())}</strong>${esc(c.phone)} | ${esc(c.email)}<br><span class="web">${esc(c.primaryWebsite)}</span></div>
      <div class="r"><strong>REGULATORY</strong>DED License: ${esc(c.tradeLicense)}<br>RERA ORN: ${esc(c.orn)} | Dubai, UAE</div>
    </div>
  </footer>
  <img class="bar-bot" data-part="footer" src="/brand/letterhead/bottom-bar.png?v=swk-brand-v10" alt="">
</div>
</body>
</html>`
}

/** Reads phrases like "2 bed marina under 2.5m" into filters. */
export function parseAsk(text: string) {
  const t = text.toLowerCase()
  const bed = /studio/.test(t) ? 0 : Number(/(\d+)\s*(?:bed|br|bhk|bedroom)/.exec(t)?.[1] ?? NaN)
  const pm = /(?:under|below|max|up to|budget)\s*(?:aed\s*)?([\d.,]+)\s*(m|mn|million|k)?/.exec(t)
  let max = pm ? Number(pm[1].replace(/,/g, '')) : NaN
  if (pm?.[2]) max *= /^k/.test(pm[2]) ? 1_000 : 1_000_000
  const words = t.replace(/(\d+\s*(?:bed|br|bhk|bedroom)s?|studio|(?:under|below|max|up to|budget)\s*(?:aed\s*)?[\d.,]+\s*(?:m|mn|million|k)?|for (?:rent|sale)|apartments?|villas?|units?|in|at|near|with|a|an|the)/g, ' ').split(/[^a-z0-9]+/).filter(w => w.length > 2)
  return { bedrooms: Number.isFinite(bed) ? bed : null, max_aed: Number.isFinite(max) ? max : null, words, rent: /rent|lease/.test(t) }
}

const WO_STATUS = ['In Progress', 'Awaiting Parts', 'Completed']
export default async function (app: FastifyInstance) {
  // ---- tenant / landlord / vendor portal. All three see only maintenance records that name their own party.
  const party = (req: any) => { need(req, 'dashboard', 'view', { portal: true }); if (!req.user?.party_id) throw bad('Portal accounts only'); return req.user.party_id as number }
  const note = (id: number, uid: number, text: string) => q.run(`INSERT INTO comments(entity, record_id, user_id, body, created_at) VALUES ('maintenance', ?, ?, ?, ?)`, id, uid, text, nowIso())
  app.get('/api/portal/messages', async (req) => accountThread({ partyId: party(req) }))
  app.post('/api/portal/messages', { config: { rateLimit: { max: 60, timeWindow: '1 hour' } } }, async (req) => {
    const pid = party(req)
    const { body } = z.object({ body: z.string().trim().min(1, 'Write a message').max(2000) }).parse(req.body ?? {})
    const p = q.get<any>(`SELECT name, phone, email FROM parties WHERE id = ?`, pid)
    return tx(() => accountWrites({ partyId: pid, source: 'Client portal', name: p?.name ?? '', phone: p?.phone ?? '', email: p?.email ?? '' }, body))
  })
  app.post('/api/portal/maintenance', async (req) => {
    const pid = party(req)
    const b = z.object({ lease_id: z.number().int(), category: z.string().max(40), description: z.string().trim().min(5).max(2000), priority: z.enum(['Low', 'Medium', 'High', 'Urgent']).optional() }).parse(req.body ?? {})
    const lease = q.get(
      `SELECT id, unit_id, landlord_id FROM leases
       WHERE id = ? AND tenant_id = ? AND deleted_at IS NULL
         AND status IN ('Active', 'Ejari Registered', 'Renewed', 'Notice Served', 'Expiring')`,
      b.lease_id,
      pid,
    )
    if (!lease) throw bad('Active lease not found')
    const rec = createRecord(getDef('maintenance'), { lease_id: lease.id, unit_id: lease.unit_id, tenant_id: pid, landlord_id: lease.landlord_id ?? null, category: b.category, description: b.description, priority: b.priority ?? 'Medium', status: 'Reported' }, SYSTEM_CTX)
    return { id: rec.id, request_no: rec.request_no }
  })
  app.post('/api/portal/maintenance/:id/vendor-update', async (req) => {
    const pid = party(req), id = idOf((req.params as any).id)
    const b = z.object({ status: z.enum(WO_STATUS as [string, ...string[]]).optional(), quote: z.number().min(0).max(10_000_000).optional(), note: z.string().max(1000).optional() }).parse(req.body ?? {})
    const m = q.get<{ id: number; status: string; landlord_approval: string | null }>(`SELECT id, status, landlord_approval FROM maintenance WHERE id = ? AND vendor_id = ? AND deleted_at IS NULL`, id, pid)
    if (!m) throw bad('Work order not found')
    if (['Completed', 'Cancelled'].includes(String(m.status || ''))) throw bad('Work order is already closed')
    if (b.status === 'Completed' && (b.quote != null || m.landlord_approval === 'Awaiting')) {
      throw bad('Wait for the landlord to approve the quote first')
    }
    const patch: Record<string, any> = {}
    if (b.status) patch.status = b.status
    if (b.quote != null) { patch.estimated_cost = b.quote; patch.landlord_approval = 'Awaiting'; patch.requires_approval = true }
    if (Object.keys(patch).length) patchRecord(getDef('maintenance'), id, patch, SYSTEM_CTX)
    if (b.note) note(id, req.user!.id, `Vendor: ${b.note}`)
    return { ok: true }
  })
  app.post('/api/portal/maintenance/:id/landlord-decision', async (req) => {
    const pid = party(req), id = idOf((req.params as any).id)
    const b = z.object({ approve: z.boolean() }).parse(req.body ?? {})
    if (!q.get(`SELECT 1 AS x FROM maintenance WHERE id = ? AND landlord_id = ? AND landlord_approval = 'Awaiting' AND deleted_at IS NULL`, id, pid)) throw bad('Nothing waiting for your approval')
    patchRecord(getDef('maintenance'), id, { landlord_approval: b.approve ? 'Approved' : 'Declined' }, SYSTEM_CTX)
    note(id, req.user!.id, b.approve ? 'Landlord approved the quote' : 'Landlord declined the quote')
    return { ok: true }
  })
  app.post('/api/portal/maintenance/:id/feedback', async (req) => {
    const pid = party(req), id = idOf((req.params as any).id)
    const b = z.object({ feedback: z.string().trim().min(2).max(1000) }).parse(req.body ?? {})
    if (!q.get(`SELECT 1 AS x FROM maintenance WHERE id = ? AND tenant_id = ? AND deleted_at IS NULL`, id, pid)) throw bad('Request not found')
    patchRecord(getDef('maintenance'), id, { tenant_feedback: b.feedback }, SYSTEM_CTX)
    return { ok: true }
  })

  app.post('/api/message-drafts/:id/send', async (req) => { need(req, 'crm', 'edit'); return sendDraft(idOf((req.params as any).id)) })

  app.get('/api/growth/ask', async (req) => {
    need(req, 'properties', 'view')
    const text = String((req.query as any).q ?? '').slice(0, 200)
    if (!text.trim()) throw bad('Type what you are looking for')
    const f = parseAsk(text)
    const rows = q.all(`SELECT u.id, u.unit_no, u.bedrooms, u.area_sqft, u.sale_price, u.rent_annual, p.title, p.sub_community, p.building_name FROM units u JOIN properties p ON p.id = u.property_id WHERE u.deleted_at IS NULL AND u.status = 'Available'`)
    const hits = rows.map(u => {
      const price = f.rent ? u.rent_annual : u.sale_price
      if (f.bedrooms != null && Number(u.bedrooms) !== f.bedrooms) return null
      if (f.max_aed != null && price > 0 && price > f.max_aed * 100) return null
      const place = `${u.title} ${u.sub_community ?? ''} ${u.building_name ?? ''}`.toLowerCase()
      const hit = f.words.filter(w => place.includes(w)).length
      if (f.words.length && !hit) return null
      return { ...u, price_aed: price / 100, score: hit }
    }).filter(Boolean).sort((a: any, b: any) => b.score - a.score).slice(0, 25)
    return { understood: f, results: hits }
  })

  // Printable branded shortlist for a buyer on Official SWK Corporate Letterhead with View / Hide / Edit controls.
  app.get('/api/growth/presentation', async (req, reply) => {
    need(req, 'properties', 'view')
    const ids = String((req.query as any).units ?? '').split(',').map(Number).filter(n => Number.isInteger(n) && n > 0).slice(0, 30)
    if (!ids.length) throw bad('Choose at least one unit')
    const client = esc(String((req.query as any).client ?? '').slice(0, 80))
    const units = q.all(`SELECT u.*, p.title, p.sub_community, p.building_name FROM units u JOIN properties p ON p.id = u.property_id WHERE u.deleted_at IS NULL AND u.id IN (${ids.map(() => '?').join(',')})`, ...ids)
    const nonce = crypto.randomBytes(16).toString('base64')
    const rows = units.map((u, idx) => {
      const floorLink = isSafeHttpUrl(u.floor_plan_url) ? `<a href="${esc(u.floor_plan_url)}" rel="noopener noreferrer">Floor plan</a> ` : ''
      const tourLink = isSafeHttpUrl(u.virtual_tour_url) ? `<a href="${esc(u.virtual_tour_url)}" rel="noopener noreferrer">Virtual tour</a>` : ''
      return `<tr data-row="${idx}"><td data-editable><b>${esc(u.title)}</b><br>${esc(u.unit_no)} · ${esc(u.sub_community ?? u.building_name ?? '')}</td><td data-editable>${esc(u.bedrooms ?? '')} bed</td><td data-editable>${esc(u.area_sqft ?? '')} sq ft</td><td data-editable>${u.sale_price ? money(u.sale_price) : u.rent_annual ? money(u.rent_annual) + ' / yr' : ''}</td><td data-part="links">${floorLink}${tourLink}</td><td class="edit-only"><button type="button" class="row-toggle" data-action="hide-row">Hide</button></td></tr>`
    }).join('')
    const today = todayStr()
    const toolbar = `<div class="toolbar">
      <strong>View / Hide / Edit Shortlist</strong>
      <label><input type="checkbox" checked data-toggle-part="header,topbar"> Header</label>
      <label><input type="checkbox" checked data-toggle-part="watermark"> Watermark</label>
      <label><input type="checkbox" checked data-toggle-part="footer"> Footer</label>
      <label><input type="checkbox" checked data-toggle-part="links"> Links</label>
      <label><input type="checkbox" checked data-toggle-part="disclaimer"> Disclaimer</label>
      <button type="button" data-action="toggle-edit">Edit Text on Page</button>
      <button type="button" data-action="show-rows">Show All Rows</button>
      <button type="button" data-action="toggle-preview">Final Preview</button>
      <button type="button" class="primary" data-action="print">Print / Save PDF</button>
    </div>`
    const script = `<script nonce="${nonce}">
(function(){
  document.querySelectorAll('input[data-toggle-part]').forEach(function(cb){
    cb.addEventListener('change', function(){
      var parts = (cb.getAttribute('data-toggle-part') || '').split(',');
      parts.forEach(function(p){
        document.querySelectorAll('[data-part="' + p + '"]').forEach(function(el){ el.classList.toggle('is-hidden', !cb.checked); });
      });
    });
  });
  document.addEventListener('click', function(ev){
    var btn = ev.target && ev.target.closest ? ev.target.closest('button[data-action]') : null;
    if (!btn) return;
    var act = btn.getAttribute('data-action');
    if (act === 'hide-row') {
      var tr = btn.closest('tr');
      if (tr) tr.classList.add('is-hidden');
    } else if (act === 'toggle-edit') {
      var b = document.body;
      var on = b.classList.toggle('edit-mode');
      b.classList.remove('final-preview');
      document.querySelectorAll('[data-editable]').forEach(function(el){ el.contentEditable = on ? 'true' : 'false'; });
      btn.textContent = on ? 'Done Editing' : 'Edit Text on Page';
    } else if (act === 'show-rows') {
      document.querySelectorAll('tr.is-hidden').forEach(function(el){ el.classList.remove('is-hidden'); });
    } else if (act === 'toggle-preview') {
      var b2 = document.body;
      b2.classList.remove('edit-mode');
      document.querySelectorAll('[data-editable]').forEach(function(el){ el.contentEditable = 'false'; });
      var p = b2.classList.toggle('final-preview');
      btn.textContent = p ? 'Exit Final Preview' : 'Final Preview';
    } else if (act === 'print') {
      window.print();
    }
  });
})();
</script>`
    reply.header('x-content-type-options', 'nosniff')
    reply.header('content-security-policy', `default-src 'self'; img-src 'self' data: blob: https:; style-src 'self' 'unsafe-inline'; script-src 'nonce-${nonce}'; script-src-attr 'none'; object-src 'none'; frame-ancestors 'self'; base-uri 'self'; form-action 'self'`)
    return reply.type('text/html; charset=utf-8').send(page(
      'Property Shortlist',
      `<div style="display:flex;justify-content:space-between;font-size:12px;color:#4a5568;margin-bottom:8px;">
        <div><strong style="color:#144272;">REF:</strong> <span data-editable>SWK/SHL/${today.replace(/-/g, '')}</span></div>
        <div><strong style="color:#144272;">DATE:</strong> <span data-editable>${today}</span></div>
      </div>
      <h1 data-editable>Curated Property Shortlist</h1>
      <div class="subject" data-editable>${client ? `Prepared exclusively for ${client}` : 'Exclusive Property Selection — SWK Properties LLC'}</div>
      <table>
        <thead><tr><th>Property</th><th>Beds</th><th>Size</th><th>Price</th><th data-part="links">Media</th><th class="edit-only">Row</th></tr></thead>
        <tbody>${rows}</tbody>
      </table>
      <p data-part="disclaimer" data-editable style="margin-top:18px;font-size:11.5px;color:#4a5568;">Prices and availability are subject to change and do not form a binding offer. Use Print / Save as PDF above to export the final client version.</p>${script}`,
      { toolbar },
    ))
  })

  // ---- e-sign
  const esignExpiryOf = (r: any): string | null => {
    if (typeof r?.expires_at === 'string' && r.expires_at) return r.expires_at
    if (typeof r?.sign_link === 'string' && r.sign_link.startsWith('expires:')) return r.sign_link.slice(8)
    return null
  }
  app.post('/api/esign/:id/send', async (req) => {
    need(req, 'documents', 'edit')
    const id = idOf((req.params as any).id), r = q.get(`SELECT status FROM esign_requests WHERE id = ? AND deleted_at IS NULL`, id)
    if (!r) throw bad('Request not found')
    if (['Signed', 'Declined'].includes(r.status)) throw bad(`This request is already ${r.status.toLowerCase()}`)
    const token = crypto.randomBytes(24).toString('hex')
    const expiresAt = new Date(Date.now() + 7 * 86_400_000).toISOString()
    const link = `${safePublicBaseUrl()}/api/public/sign/${token}`
    // Store only the SHA-256 token hash and expiry metadata in DB — never persist the plaintext bearer signing link.
    q.run(`UPDATE esign_requests SET status = 'Sent', sign_token_hash = ?, sign_link = ? WHERE id = ?`, hashToken(token), `expires:${expiresAt}`, id)
    return { link, expires_at: expiresAt }
  })
  const find = (token: string) => (/^[0-9a-f]{48}$/.test(token) ? q.get(`SELECT * FROM esign_requests WHERE sign_token_hash = ? AND deleted_at IS NULL`, hashToken(token)) : null)
  app.get('/api/public/sign/:token', { config: { rateLimit: { max: 30, timeWindow: '1 minute' } } }, async (req, reply) => {
    const r = find((req.params as any).token)
    if (!r) return reply.status(404).type('text/html; charset=utf-8').send(page('Not found', '<h1>Link not found</h1>'))
    const exp = esignExpiryOf(r)
    if (r.status === 'Sent' && exp && exp <= nowIso()) {
      q.run(`UPDATE esign_requests SET status = 'Expired' WHERE id = ? AND status = 'Sent'`, r.id)
      return reply.status(410).type('text/html; charset=utf-8').send(page('Expired', '<h1>This signing link has expired</h1>'))
    }
    if (r.status !== 'Sent') return reply.type('text/html; charset=utf-8').send(page(r.title, `<h1>${esc(r.title)}</h1><p>This document is ${esc(r.status.toLowerCase())}.</p>`))
    return reply.type('text/html; charset=utf-8').send(page(r.title, `<h1>${esc(r.title)}</h1><pre>${esc(r.document_text)}</pre><p><small>Fingerprint ${esc(r.document_hash)}</small></p><form method="post"><label>Type your full name to sign<input name="name" required maxlength="120" autocomplete="name"></label><button>I agree and sign</button> <button class="ghost" name="decline" value="1" formnovalidate>Decline</button></form>`))
  })
  app.post('/api/public/sign/:token', { config: { rateLimit: { max: 20, timeWindow: '1 minute' } } }, async (req, reply) => {
    const r = find((req.params as any).token)
    if (!r || r.status !== 'Sent') return reply.status(404).type('text/html; charset=utf-8').send(page('Not available', '<h1>This link is no longer valid</h1>'))
    const exp = esignExpiryOf(r)
    if (exp && exp <= nowIso()) {
      q.run(`UPDATE esign_requests SET status = 'Expired' WHERE id = ? AND status = 'Sent'`, r.id)
      return reply.status(410).type('text/html; charset=utf-8').send(page('Expired', '<h1>This signing link has expired</h1>'))
    }
    const b = (req.body ?? {}) as any
    if (b.decline) {
      const upd = q.run(`UPDATE esign_requests SET status = 'Declined' WHERE id = ? AND status = 'Sent'`, r.id)
      if (Number((upd as any)?.changes ?? 0) !== 1) return reply.status(409).type('text/html; charset=utf-8').send(page('Already completed', '<h1>This link has already been used</h1>'))
      return reply.type('text/html; charset=utf-8').send(page('Declined', '<h1>Declined</h1>'))
    }
    const name = String(b.name ?? '').trim()
    if (name.length < 3) return reply.status(400).type('text/html; charset=utf-8').send(page('Name needed', '<h1>Type your full name to sign</h1>'))
    const upd = q.run(`UPDATE esign_requests SET status = 'Signed', signed_at = ?, signed_name = ?, signed_ip = ? WHERE id = ? AND status = 'Sent'`, nowIso(), name.slice(0, 120), req.ip, r.id)
    if (Number((upd as any)?.changes ?? 0) !== 1) return reply.status(409).type('text/html; charset=utf-8').send(page('Already completed', '<h1>This document has already been signed</h1>'))
    return reply.type('text/html; charset=utf-8').send(page('Signed', `<h1>Thank you, ${esc(name)}</h1><p>Your signature on "${esc(r.title)}" has been recorded.</p>`))
  })
}
