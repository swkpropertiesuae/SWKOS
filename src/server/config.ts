import path from 'node:path'
import fs from 'node:fs'
import crypto from 'node:crypto'

const env = process.env
const bool = (v: string | undefined, d: boolean) => (v === undefined || v === '' ? d : ['1', 'true', 'yes', 'on'].includes(v.toLowerCase()))

if (process.env.REQUIRE_DATABASE_URL === 'true' && !process.env.DATABASE_URL) {
  // Hosts with a disposable disk (e.g. Cloudflare Containers) set this so a missing secret can never silently create a throw-away SQLite database.
  throw new Error('DATABASE_URL is required on this host but is not set. Refusing to start on a local database file.')
}

/** In production the well-known default passwords are never used: without an explicit env value a random one is generated and printed once at first start. */
const production = (env.NODE_ENV ?? 'development') === 'production'
const initialPassword = (value: string | undefined, fallback: string) => {
  const clean = value?.trim()
  return clean ? { password: clean, generated: false } : production ? { password: crypto.randomBytes(12).toString('base64url') + 'aA1', generated: true } : { password: fallback, generated: false }
}
/** Development and test sign-ins only. A production account that still has one of these is closed at start-up (retirePublishedPasswords). */
export const DEV_DEFAULT_PASSWORDS = ['Shabib@swk.properties', 'SWK@Admin2026', 'Admin@swk.properties', 'SWK@Manager2026', 'SWK@Talha2026', 'SWK@Advisor2026'] as const
const [devOwner, devAdmin, devAdminSwk, devManager, devBdm, devAdvisor] = DEV_DEFAULT_PASSWORDS
const ownerInit = initialPassword(env.OWNER_PASSWORD, devOwner)
const adminInit = initialPassword(env.ADMIN_PASSWORD, devAdmin)
const adminSwkInit = initialPassword(env.ADMIN_SWK_PASSWORD?.trim() || env.ADMIN_PASSWORD?.trim(), devAdminSwk)
const managerInit = initialPassword(env.MANAGER_PASSWORD, devManager)
const bdmInit = initialPassword(env.BDM_PASSWORD, devBdm)
const advisorInit = initialPassword(env.ADVISOR_PASSWORD, devAdvisor)

export const config = {
  env: env.NODE_ENV ?? 'development',
  isProd: (env.NODE_ENV ?? 'development') === 'production',
  port: Number(env.PORT ?? 8080),
  host: env.HOST ?? '0.0.0.0',
  dataDir: path.resolve(env.DATA_DIR ?? 'data'),
  /** When set, the app runs on PostgreSQL (e.g. Supabase) instead of the local SQLite file. */
  databaseUrl: env.DATABASE_URL ?? '',
  pgSchema: (env.PG_SCHEMA ?? 'swk').replace(/[^a-z0-9_]/gi, '').toLowerCase() || 'swk',
  baseUrl: env.PUBLIC_URL ?? '',
  timezone: 'Asia/Dubai', // fixed: every time in the OS is Dubai time
  /** Keep production database clean at first start unless STARTER_DATA=true is explicitly set. */
  starterData: bool(env.STARTER_DATA, false),
  /** Adds the catalogued Dubai off-plan launches (src/shared/offplan-launches.ts) once each at start-up. */
  offplanLaunches: bool(env.OFFPLAN_LAUNCHES, true),
  /** Set to a new token (for example a date) to clear all business data once, after taking a backup, on the next start. */
  resetToken: (env.RESET_BUSINESS_DATA_ON_START ?? '').trim(),
  baseCurrency: env.BASE_CURRENCY ?? 'AED',
  cookieSecure: env.COOKIE_SECURE === undefined ? undefined : bool(env.COOKIE_SECURE, true),
  sessionHours: Number(env.SESSION_HOURS ?? 12),
  trustProxy: bool(env.TRUST_PROXY, false),
  /** Only Cloudflare overwrites CF-Connecting-IP. Elsewhere (AWS CloudFront / ALB) a client can send that header itself, so it is honoured in production only when this is set. */
  behindCloudflare: bool(env.BEHIND_CLOUDFLARE, false),
  corsAllowedOrigins: (env.CORS_ALLOWED_ORIGINS ?? '')
    .split(',')
    .map(s => s.trim().replace(/\/+$/, '').toLowerCase())
    .filter(Boolean),
  amplifyAppId: (env.AMPLIFY_APP_ID ?? '').trim().toLowerCase().replace(/[^a-z0-9]/g, ''),
  maxUploadMb: Number(env.MAX_UPLOAD_MB ?? 95),
  demo: { enabled: bool(env.DEMO_ENABLED, false), email: (env.DEMO_EMAIL ?? 'demo@swkpropertiesuae.com').toLowerCase(), password: env.DEMO_PASSWORD ?? 'Demo@SWK2026' },
  accounts: {
    ownerEmail: (env.OWNER_EMAIL ?? 'shabib@swk.properties').toLowerCase(),
    ownerName: env.OWNER_NAME ?? 'Shabib Siraj',
    ownerPassword: ownerInit.password,
    ownerPasswordGenerated: ownerInit.generated,
    adminSwkEmail: (env.ADMIN_SWK_EMAIL ?? 'admin@swk.properties').toLowerCase(),
    adminSwkName: env.ADMIN_SWK_NAME ?? 'SWK Admin',
    adminSwkPassword: adminSwkInit.password,
    adminSwkPasswordGenerated: adminSwkInit.generated,
    adminEmail: (env.ADMIN_EMAIL ?? 'admin@swkpropertiesuae.com').toLowerCase(),
    adminName: env.ADMIN_NAME ?? 'SWK Admin',
    adminPassword: adminInit.password,
    adminPasswordGenerated: adminInit.generated,
    managerEmail: (env.MANAGER_EMAIL ?? 'manager@swkpropertiesuae.com').toLowerCase(),
    managerName: env.MANAGER_NAME ?? 'Mohammad Haseeb',
    managerPassword: managerInit.password,
    managerPasswordGenerated: managerInit.generated,
    bdmEmail: (env.BDM_EMAIL ?? 'talha@swkpropertiesuae.com').toLowerCase(),
    bdmName: env.BDM_NAME ?? 'Talha Shabbir',
    bdmPassword: bdmInit.password,
    bdmPasswordGenerated: bdmInit.generated,
    advisorPassword: advisorInit.password,
  },
  smtp: {
    host: env.SMTP_HOST ?? '',
    port: Number(env.SMTP_PORT ?? 587),
    user: env.SMTP_USER ?? '',
    pass: env.SMTP_PASS ?? '',
    from: env.SMTP_FROM ?? '',
    secure: bool(env.SMTP_SECURE, false),
  },
}

export const dirs = {
  demo: path.join(config.dataDir, 'demo'),
  data: config.dataDir,
  uploads: path.join(config.dataDir, 'uploads'),
  backups: path.join(config.dataDir, 'backups'),
  db: path.join(config.dataDir, 'swk.db'),
}

export function ensureDirs() {
  for (const d of [dirs.data, dirs.uploads, dirs.backups, dirs.demo]) fs.mkdirSync(d, { recursive: true })
}

/** Backup files: a copy of the SQLite file, or a gzip NDJSON snapshot when running on PostgreSQL. */
export const BACKUP_EXT = config.databaseUrl ? '.json.gz' : '.db'
export const isBackupFile = (f: string) => f.endsWith('.db') || f.endsWith('.json.gz')
