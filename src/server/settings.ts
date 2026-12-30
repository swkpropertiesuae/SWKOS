import { q,currentDb,inDemo } from './db'
import { nowIso,safeJson } from './util'
import { config,dirs } from './config'
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'

import { CONNECTOR_FIELDS,CONNECTOR_SECRET_KEYS } from './integrations/connectors'
import { SWK_COMPANY_ADDRESS, SWK_COMPANY_EMAIL, SWK_COMPANY_NAME, SWK_COMPANY_PHONE, SWK_TRADE_LICENSE, corporateFooterDetails } from '../shared/corporate-footer'
export const SETTING_DEFAULTS: Record<string, any> = {
  ...Object.fromEntries(CONNECTOR_FIELDS.map(f => [f.key, f.type === 'bool' ? false : ''])), lead_sla_minutes: 15, lead_pool_after_minutes: 60,
  company_name: SWK_COMPANY_NAME,
  branch_scoped_roles: '', masked_fields: '', unit_hold_hours: 48,
  company_address: SWK_COMPANY_ADDRESS,
  company_phone: SWK_COMPANY_PHONE,
  company_email: SWK_COMPANY_EMAIL,
  company_info_email: SWK_COMPANY_EMAIL,
  company_website: 'www.swkpropertiesuae.com · www.swk.properties · www.swk.rent',
  company_trn: '',
  company_trade_license: SWK_TRADE_LICENSE,
  // Company-wide menu layout: hidden / renamed built-in sections and items, plus the Owner's own sections (routes/layout.ts).
  nav_layout: {},
  base_currency: config.baseCurrency,
  quote_validity_days: 14,
  min_margin_pct: 8,
  bill_approval_limit: 25000,
  payment_approval_limit: 25000,
  lock_date: '',
  quote_terms: 'Fees are as agreed on the signed mandate and are subject to VAT at the applicable rate. Government fees (DLD transfer, Ejari, trustee office) are collected on behalf of the relevant authority and are shown separately. This quotation does not include third-party services, mortgage costs or legal advice unless stated.',
  invoice_terms: 'Payment is due by the due date shown. Please quote the invoice number on remittance. Queries must be raised within 7 days of the invoice date. Late payment may attract a handling charge and suspension of credit.',
  invoice_footer: '',
  invoice_no_pattern: '{prefix}{YY}{seq:5}',
  document_seal: '',
  document_signature: '',
  document_seal_default: false,
  bank_details: '',
  smtp_host: '', smtp_port: 587, smtp_user: '', smtp_pass: '', smtp_from: '', smtp_secure: false,
  tracking_public_enabled: true,
  weight_divisor_air: 6000,
  weight_divisor_courier: 5000,
  free_days_default: 7,
  // --- e-mail (Resend / SMTP)
  mail_accounts: '', mail_provider: 'auto', resend_api_key: '', resend_from: '',
  // --- file storage (AWS bucket or Cloudflare R2)
  storage_provider: 'local', s3_region: 'eu-north-1', s3_bucket: '', s3_access_key_id: '', s3_secret_access_key: '', r2_account_id: '', r2_access_key_id: '', r2_secret_access_key: '', r2_bucket: '', r2_backup_nightly: true,
  // --- Supabase (Postgres replica for BI / disaster recovery)
  supabase_url: '', supabase_service_key: '', supabase_sync: false, supabase_cursors: {},
  // --- WhatsApp Cloud API & Embedded Baileys QR Linked Devices
  wa_enabled: false, wa_phone_number_id: '', wa_access_token: '', wa_verify_token: '', wa_app_secret: '', wa_owner_numbers: '', wa_default_country_code: '971',
  wa_template_lang: 'en', wa_tpl_notify: '', wa_tpl_reminder: '', wa_tpl_report: '',
  wa_auto_leads: true, wa_auto_milestones: false, wa_auto_overdue: false, wa_owner_daily_report: false, wa_staff_bot: true, wa_customer_bot: true,
  wa_baileys_enabled: true, wa_baileys_max_active: 8, wa_baileys_sleep_idle_personal: false, wa_baileys_allow_automations: true,
  wa_brief_morning_enabled: true, wa_brief_morning_time: '08:30', wa_brief_night_enabled: true, wa_brief_night_time: '20:30',
  wa_brief_send_to_owner_self: true, wa_brief_include_1030_attendance: true,
  // --- Voice (AI receptionist over a SIP trunk, e.g. du)
  // --- Review requests: when an opportunity is won, a message draft asking for a review is created for approval (only when this https link is set)
  review_request_link: '',
  voice_enabled: false, voice_secret: '', lead_webhook_secret: '', voice_transfer_number: '', voice_greeting_en: '', voice_greeting_ar: '', voice_record_notice: true, voice_retention_days: 90,
  // --- Hard-Masked Agent Bridge Calling (Zero Phone History Exposure)
  masked_call_provider: 'none', masked_call_caller_id: '', masked_call_twilio_sid: '', masked_call_twilio_token: '', masked_call_webhook_url: '', masked_call_webhook_secret: '', masked_call_record: true,
  // --- Marketing calls: the hours UAE rules allow (Cabinet Resolution 57 of 2024), as HH:MM-HH:MM in Dubai time
  marketing_call_hours: '09:00-18:00',
  // --- AI
  ai_enabled: false, ai_provider: 'groq', ai_base_url: '', ai_api_key: '', ai_model: '', ai_fallback_provider: '', ai_fallback_base_url: '', ai_fallback_api_key: '', ai_fallback_model: '', ai_fallback2_provider: '', ai_fallback2_base_url: '', ai_fallback2_api_key: '', ai_fallback2_model: '', ai_cloudflare_account_id: '', ai_cloudflare_gateway_token: '', ai_company_context: '',
  // AI providers nobody's data may be sent to (Owner can change in Integrations → AI). DeepSeek: data stored in China.
  ai_blocked_providers: ['deepseek'],
  ai_allow_nonvault_vision_free: false, ai_staff_daily_req_limit: 150, ai_staff_rpm_limit: 10,
  // --- Web Search (Utilities Unified Search)
  // Data.Dubai (DLD open data) key, the last night check of permits and adverts, and the last DLD row that was compared with our permits
  data_dubai_api_key: '', permit_night: null, permit_match_after: 0,
  web_search_provider: 'duckduckgo', web_search_api_key: '', web_search_searxng_url: '',
  web_search_tavily_key: '', web_search_exa_key: '', web_search_parallel_key: '', web_search_firecrawl_key: '', web_search_llmlayer_key: '',
  // --- SIP / VoIP Softphone (Short-Lived WS Session Tokens + Regional coturn TURN)
  sip_enabled: false, sip_ws_url: '', sip_domain: '', sip_outbound_proxy: '', sip_ice_servers: '[]', sip_caller_id_mode: 'company_main', sip_vault_bridge_prefix: '', sip_webhook_secret: '',
  sip_ws_token_secret: '', sip_ws_token_ttl_s: 900,
  sip_turn_urls: '', sip_turn_secret: '', sip_turn_ttl_s: 3600, sip_turn_region: 'UAE / Dubai (me-central-1)', sip_ice_transport_policy: 'all',
  // --- LiveKit SFU (Real Voice & Video Calling across Mobile Native & Web Inside Chat)
  livekit_url: '', livekit_api_key: '', livekit_api_secret: '',
  // --- SWK Cloud PBX & WebRTC Extensions (Standalone Inside App)
  pbx_enabled: false,
  pbx_api_key: '',
  pbx_api_secret: '',
  pbx_id: '',
  pbx_default_did: '',
  pbx_sms_sender_id: '',
  pbx_webhook_secret: '',
  pbx_auto_leads: true,
  pbx_auto_route: true,
  pbx_webrtc_enabled: true,
  pbx_recording_default: true,
  pbx_direct_numbers: '[]',
  pbx_numbers: '[]',
  // --- Push Notifications (Web Push VAPID & FCM)
  vapid_public_key: '', vapid_private_key: '', fcm_service_account_json: '', push_hide_preview_global: false,
  // --- Office Reception QR & Office Wi-Fi Anti-Loophole Security
  office_wifi_ssid: 'XAVIER BUSINESS',
  office_wifi_public_ips: '',
  office_wifi_names: {},
  office_gps_name: 'Al Saqr Business Tower, Sheikh Zayed Road, Dubai',
  office_gps_lat: '25.2131',
  office_gps_lng: '55.2768',
  office_gps_radius_m: 200,
  office_gps_enforce: false,
  qr_token_secret: '',
  qr_mode: 'rotating',
  qr_step_seconds: 20,
  qr_require_live_camera: true,
  qr_fixed_version: 1,
  device_binding_enforce: true,
  gps_max_accuracy_m: 150,
  mobile_require_device_approval: false, gps_retention_days: 90, field_duty_auto_stop_hour: 21,
  // --- tracking
  tracking_provider: 'none', tracking_api_key: '', tracking_webhook_secret: '',
  // --- e-invoicing (UAE PINT AE / Peppol)
  einv_enabled: false, einv_asp_name: '', einv_asp_appointed_on: '', einv_endpoint: '', einv_api_key: '', einv_endpoint_id: '', einv_scheme_id: '0235', einv_auto_submit: false,
  // --- bank feed
  bank_webhook_secret: '',
  // --- attendance (monthly sheet and payroll): N late days = one day of pay (0 = lates cost nothing), public holidays
  attendance_policy: { latesPerDay: 0, holidays: [] },
  // --- WPS
  wps_employer_id: '', wps_bank_routing: '', wps_employer_ref: '',
  // --- UAE compliance
  company_address_ar: '', establishment_card_no: '', establishment_card_expiry: '', ct_application_reference: '', ct_application_date: '', ct_application_status: '',
  company_name_ar: '', licence_name_en: '', licence_authority: '', licence_issue_date: '', licence_expiry_date: '', dcci_no: '', commercial_register_no: '', company_legal_form: '',
  vat_registered: true, vat_filing_frequency: 'Quarterly', ct_registered: false, ct_trn: '', financial_year_end: '12-31', einv_revenue_over_50m: false,
  compliance_mode: 'enforce', activity_scope_mode: 'warn', sanctions_review_days: 365,
  // --- UAE real estate rules (indicative defaults: confirm with RERA / DLD / your adviser)
  rent_cap_mode: 'enforce', aml_cash_threshold: 55000, aml_filing_days: 5,
  gemini_api_key: '', veo_model: 'veo-3.0-fast-generate-001', meshy_api_key: '',
  website_github_token: '', website_github_repo: '', website_github_branch: '', website_deploy_hook_url: '',
  ui_lang: 'en',
  // Owner-only access matrix (src/shared/rbac-matrix.ts). Written only through /api/owner/rbac.
  rbac_role_overrides: {}, rbac_user_overrides: {},
  seeded: {},
}
export const SECRET_SETTINGS = new Set(['qr_token_secret', ...CONNECTOR_SECRET_KEYS, 'meta_webhook_secret', 'meta_verify_token', 'mail_accounts', 'smtp_pass', 'resend_api_key', 'r2_secret_access_key', 's3_secret_access_key', 'supabase_service_key', 'wa_access_token', 'wa_app_secret', 'wa_verify_token', 'ai_api_key', 'ai_fallback_api_key', 'ai_fallback2_api_key', 'ai_cloudflare_gateway_token', 'gemini_api_key', 'meshy_api_key', 'website_github_token', 'website_deploy_hook_url', 'tracking_api_key', 'data_dubai_api_key', 'tracking_webhook_secret', 'voice_secret', 'lead_webhook_secret', 'einv_api_key', 'bank_webhook_secret', 'masked_call_twilio_token', 'masked_call_webhook_secret', 'web_search_api_key', 'web_search_tavily_key', 'web_search_exa_key', 'web_search_parallel_key', 'web_search_firecrawl_key', 'web_search_llmlayer_key', 'sip_webhook_secret', 'sip_ws_token_secret', 'sip_turn_secret', 'sip_ice_servers', 'livekit_api_secret', 'pbx_api_key', 'pbx_api_secret', 'pbx_webhook_secret', 'vapid_private_key', 'fcm_service_account_json'])

const caches = new WeakMap<object, Record<string, any>>()
export function loadSettings(): Record<string, any> {
  let cache = caches.get(currentDb()) ?? null
  if (!cache) {
    cache = { ...SETTING_DEFAULTS }
    caches.set(currentDb(), cache)
    for (const r of q.all<{ key: string; value: string }>('SELECT key, value FROM settings')) { const val = safeJson(r.value, null); cache[r.key] = SECRET_SETTINGS.has(r.key) && typeof val === 'string' ? decryptSecret(val) : val }
    cache.company_phone = SWK_COMPANY_PHONE // fixed for every client (shared/client-contact.ts); a saved value is ignored
    // environment overrides for SMTP so secrets can live outside the DB
    const s = config.smtp
    if (s.host && !cache.smtp_host && !inDemo()) { cache.smtp_host = s.host; cache.smtp_port = s.port; cache.smtp_user = s.user; cache.smtp_pass = s.pass; cache.smtp_from = s.from; cache.smtp_secure = s.secure }
  }
  return cache
}
export const getSetting = <T = any>(key: string): T => loadSettings()[key] as T
export function setSettings(patch: Record<string, any>) {
  for (const [k, v] of Object.entries(patch)) {
    if (!(k in SETTING_DEFAULTS) || k === 'company_phone') continue
    const stored = SECRET_SETTINGS.has(k) && typeof v === 'string' && v ? encryptSecret(v) : v
    q.run(`INSERT INTO settings(key, value, updated_at) VALUES (?,?,?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`, k, JSON.stringify(stored), nowIso())
  }
  caches.delete(currentDb())
}
export function publicSettings(includeSecrets = false) {
  // Internal settings (including pending authenticator secrets and raw official seal/signature graphics) never belong in a broad API response.
  const loaded = loadSettings()
  const s = Object.fromEntries(Object.keys(SETTING_DEFAULTS).map(k => [k, loaded[k]]))
  delete s.seeded; delete s.supabase_cursors
  s.has_document_seal = Boolean(loaded.document_seal)
  s.has_document_signature = Boolean(loaded.document_signature)
  if (!includeSecrets) {
    for (const k of SECRET_SETTINGS) s[k] = s[k] ? '********' : ''
    s.document_seal = ''
    s.document_signature = ''
  }
  return s
}

// ---- secret encryption (AES-256-GCM). Key: APP_SECRET env var, or an auto-generated key file in the data directory.
let key: Buffer | null = null
let warnedMissingAppSecret = false
function secretKey(): Buffer {
  if (key) return key
  const env = (process.env.APP_SECRET || '').trim()
  if (env) {
    if (config.isProd && env.length < 32 && process.env.REQUIRE_APP_SECRET === 'true') {
      throw new Error('APP_SECRET must be at least 32 characters when REQUIRE_APP_SECRET=true in production')
    }
    key = crypto.createHash('sha256').update(env).digest()
  } else {
    if (config.isProd && process.env.REQUIRE_APP_SECRET === 'true') {
      throw new Error('APP_SECRET is required in production when REQUIRE_APP_SECRET=true')
    }
    if (config.isProd && !warnedMissingAppSecret) {
      warnedMissingAppSecret = true
      console.warn('[security] APP_SECRET is not set in production; falling back to data/.secret. Set a 32+ char APP_SECRET env var so encrypted secrets survive volume resets.')
    }
    const f = path.join(dirs.data, '.secret')
    if (!fs.existsSync(f)) fs.writeFileSync(f, crypto.randomBytes(32).toString('hex'), { mode: 0o600 })
    key = Buffer.from(fs.readFileSync(f, 'utf8').trim(), 'hex')
  }
  return key
}
export function encryptSecret(v: string): string {
  if (!v || v.startsWith('enc:v1:')) return v
  const iv = crypto.randomBytes(12), c = crypto.createCipheriv('aes-256-gcm', secretKey(), iv)
  const enc = Buffer.concat([c.update(v, 'utf8'), c.final()])
  return 'enc:v1:' + Buffer.concat([iv, c.getAuthTag(), enc]).toString('base64')
}
export function decryptSecret(v: string): string {
  if (typeof v !== 'string' || !v.startsWith('enc:v1:')) return v
  try {
    const b = Buffer.from(v.slice(7), 'base64'), d = crypto.createDecipheriv('aes-256-gcm', secretKey(), b.subarray(0, 12))
    d.setAuthTag(b.subarray(12, 28))
    return Buffer.concat([d.update(b.subarray(28)), d.final()]).toString('utf8')
  } catch {
    console.error('[security] Failed to decrypt enc:v1 secret — check that APP_SECRET / data/.secret matches the key that encrypted it.')
    return ''
  }
}
export function hmacWithAppSecret(payload: string): string {
  return crypto.createHmac('sha256', secretKey()).update(payload).digest('hex')
}

/** Company details as currently saved in Settings (falling back to the official defaults), for pages and documents. */
export function companyDetails() {
  return corporateFooterDetails({
    company_name: getSetting('company_name'), company_address: getSetting('company_address'), company_phone: getSetting('company_phone'),
    company_email: getSetting('company_email'), company_info_email: getSetting('company_info_email'), company_website: getSetting('company_website'),
    company_trade_license: getSetting('company_trade_license'),
  })
}
