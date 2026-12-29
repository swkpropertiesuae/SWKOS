# Embedded WhatsApp QR Bridge (Baileys v7) & 2x Daily Complete Owner Briefings Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Embed an encrypted, multi-session Baileys v7 WhatsApp Linked-Device bridge inside SWK OS so Owner and all staff link their existing phones via QR / Pairing Code for \$0 with dual privacy modes (`personal_crm` vs `company_full`), while delivering automated Morning & Night Complete Company Briefs to the Owner over WhatsApp.

**Architecture:** Official `baileys@^7.3.1` sockets run inside the existing `swkos` Node 22 process with AES-256-GCM encrypted auth keys stored in SQLite/PostgreSQL (`wa_baileys_sessions`, `wa_baileys_auth_keys`), guarded by a socket cap + LRU standby for the 1 GB Lightsail VM. Outbound routing uses explicit transport scopes (`company_only`, `owner_briefing`, explicit `sessionId`) so personal phones never leak Vault numbers or send automated client reminders, while a dedicated `owner-briefings.ts` module compiles and delivers the Morning (`08:30`) and Night (`20:30`) complete company briefs via a shared `deliverToOwners()` helper.

**Tech Stack:** Node >= 22 (ESM), TypeScript, Fastify 5, React 19, TanStack Query, `baileys@^7.3.1`, `qrcode@^1.5.4`, `better-sqlite3` + `pg` (`PgDatabase`/`toPg`), AES-256-GCM (`encryptSecret`/`decryptSecret`), `tsx` test runner (`node --import tsx`).

**Spec:** [`docs/superpowers/specs/2026-12-29-whatsapp-baileys-briefings-design.md`](../specs/2026-12-29-whatsapp-baileys-briefings-design.md)

## Global Constraints

- Official WhiskeySockets `baileys@^7.3.1` only (never third-party forks); silent logger (`level: 'silent'`), `syncFullHistory: false`, `markOnlineOnConnect: false`, `generateHighQualityLinkPreview: false`.
- Dual SQLite + Supabase PostgreSQL SQL compatibility (`schema.ts` `MIGRATIONS` + `ddl()`, `db.ts` `toPg()`, `dubai_day()`, `todayStr()`).
- All Baileys credential/Signal key columns end in `_enc` and store AES-256-GCM ciphertext (`encryptSecret`/`decryptSecret`); never mirrored by `src/server/integrations/supabase.ts`.
- Live Baileys sockets are strictly disabled inside the Demo workspace (`inDemo() === true`).
- `src/server/staff-access.ts` must never be imported from `src/web` or `src/shared` (`tests/client-leak.ts`).
- `crm_synced = 0` rows on `personal_crm` lines are permanently private to `owner_user_id` across all APIs and `/api/e/whatsapp_messages` (even if the line is later switched to `company_full`).
- Leads Vault Zero-Leak (`vault:VL-xxxx`) and Manager Haseeb ↔ Owner Shabib / Independent Rex isolation (`tests/role-visibility.ts`) must remain 100% intact.
- Already-shipped native `mobile-inside` calls to `/api/inside/whatsapp/*` without a `scope` parameter must remain backwards-compatible.

## Review Focus

1. **Phone-number formatting & Baileys v7 LID normalization:** UAE inputs (`050 123 4567`, `+971-50-123-4567`, `00971501234567`) and `@lid` JIDs with `remoteJidAlt` must normalize identically so CRM matching, Owner self-chat detection, and Vault masking never miss or duplicate threads. *(Pinned in Task 2)*
2. **Corrupted or rotated `APP_SECRET` on boot:** If `decryptSecret()` returns empty/invalid JSON for a session's stored `creds`, boot/connect must mark that session `error` cleanly instead of crashing the server with an unhandled exception. *(Pinned in Task 2)*
3. **Owner *"Message Yourself"* infinite bot echo loop:** When Owner links their own phone and receives a briefing or Staff Bot reply in self-chat, WhatsApp echoes `fromMe: true` messages back on `messages.upsert`; bot-sent IDs must be tracked so the bot never triggers on its own replies. *(Pinned in Task 2)*
4. **Empty Day-1 production database briefings:** With zero leads, deals, invoices, receipts, attendance, or daily reports in the DB, `buildOwnerMorningBrief()` and `buildOwnerNightBrief()` must return clean zero-`NaN`, zero-`undefined` WhatsApp summaries without throwing. *(Pinned in Task 4)*
5. **Invalid briefing times & rapid double-clicks:** Out-of-range `HH:MM` values (`25:99`, morning `18:00`) must fail with HTTP 400, and concurrent `connect` calls for the same `sessionId` must serialize/coalesce rather than spawning duplicate sockets. *(Pinned in Tasks 2 & 5)*

---

## File Structure

| File | Responsibility |
|---|---|
| `package.json` | Add `baileys@^7.3.1` dependency |
| `src/server/schema.ts` | Add migration `038_whatsapp_baileys_sessions` (`wa_baileys_sessions`, `wa_baileys_auth_keys`) |
| `src/shared/entities/automation.ts` | Add `session_id`, `owner_user_id`, `crm_synced`, `transport` fields to `whatsapp_messages` |
| `src/server/settings.ts` | Add `wa_baileys_*` and `wa_brief_*` defaults to `SETTING_DEFAULTS` |
| `src/server/integrations/catalog.ts` | Expose Baileys RAM/automation settings in Admin Integrations WhatsApp section |
| `src/server/integrations/whatsapp-baileys.ts` | **(New)** Encrypted DB auth state, Baileys v7 socket lifecycle, QR/Pairing code, LRU standby cap, rate throttle, inbound upsert/privacy/Vault/self-chat handler, test factory seam |
| `src/server/integrations/whatsapp.ts` | Unified `sendWhatsApp` transport scopes (`company_only`, `owner_briefing`, explicit `sessionId`), `waCompanyRelayConfigured`, `waAnyConfigured`, shared `deliverToOwners()`, `morning`/`night` bot commands |
| `src/server/integrations/owner-briefings.ts` | **(New)** `buildOwnerMorningBrief`, `buildOwnerNightBrief`, `sendOwnerCompleteBrief`, briefing config read/write |
| `src/server/domain/lead-vault.ts` | Skip `personal_crm` sessions in `stampExistingCommsForVaultLead()`; enforce privacy/confidential redaction in `sanitizeCrudRowsForVault()` |
| `src/server/domain/deal-scope.ts` | Enforce `whatsapp_messages` privacy (`crm_synced = 0`), confidential Owner origins, and Manager ↔ Owner/Rex isolation in SQL |
| `src/server/scheduler.ts` | Replace overlapping morning jobs with persistent Morning & Night Complete Briefs + gated 10:30 attendance |
| `src/server/index.ts` | Call `bootBaileysSessions()` post-listen and `shutdownBaileysSessions()` on `SIGTERM`/`SIGINT` |
| `src/server/routes/swk-ops.ts` | Delegate `sendOwnerMorningBriefing()` to `sendOwnerCompleteBrief('morning')`; use `deliverToOwners()` in `sendOwner1030AttendanceReport()` |
| `src/server/routes/pbx.ts`, `src/server/domain/crm-vault.ts`, `src/server/domain/followups.ts` | Use `transportScope: 'company_only'` and `waCompanyRelayConfigured()` for blind Vault & automated client drafts |
| `src/server/routes/whatsapp-baileys.ts` | **(New)** REST routes for Baileys status/connect/disconnect/session-patch/sync-thread and Owner briefings config/send-now |
| `src/server/routes/integrations.ts` & `src/server/routes/inside-app.ts` | Multi-scope (`mine`, `company`, `session:<id>`) threads, thread messages, and send endpoints + unscoped `mobile-inside` compatibility |
| `src/server/lib/rbac-enforce.ts` & `src/server/app.ts` | Register `whatsapp-baileys` routes; allow `/api/whatsapp/baileys/*`, `/api/whatsapp/briefings/*`, and `?scope=mine` independently of `crm.whatsapp` |
| `src/shared/access.ts` & `src/web/App.tsx` | Allow Restricted Staff to open `/whatsapp` via `<StaffGuard>` for their own linked WhatsApp |
| `src/web/components/WhatsAppLinkManager.tsx` | **(New)** Reusable QR/Pairing modal, privacy selector, Owner 2x Briefings card, Team Company SIMs manager |
| `src/web/pages/WhatsAppPage.tsx` & `src/web/pages/inside/ExternalLinesPanels.tsx` | Integrate `<WhatsAppLinkManager />`, scope tabs, line badges, opt-in "Sync to CRM", Manager view-only guard |
| `tests/whatsapp-baileys-schema.ts`, `tests/whatsapp-baileys-engine.ts`, `tests/whatsapp-baileys-routing.ts`, `tests/whatsapp-owner-briefings.ts`, `tests/whatsapp-baileys.ts`, `tests/run-all.sh` | **(New/Updated)** Complete automated TDD verification suites |

---

### Task 1: Dependency, Schema Migration (`038`), Entity Fields & Settings

**Files:**
- Modify: `package.json`
- Modify: `src/server/schema.ts:1547-1580`
- Modify: `src/shared/entities/automation.ts:55-62`
- Modify: `src/server/settings.ts:48-52`
- Modify: `src/server/integrations/catalog.ts:28-43`
- Test: `tests/whatsapp-baileys-schema.ts`

**Interfaces:**
- Produces:
  - DB tables `wa_baileys_sessions` and `wa_baileys_auth_keys` (SQLite + PostgreSQL compatible via `ddl()`)
  - Entity columns on `whatsapp_messages`: `session_id` (int), `owner_user_id` (int), `crm_synced` (bool, default `true`), `transport` (text)
  - Settings keys in `SETTING_DEFAULTS`: `wa_baileys_enabled`, `wa_baileys_max_active`, `wa_baileys_sleep_idle_personal`, `wa_baileys_allow_automations`, `wa_brief_morning_enabled`, `wa_brief_morning_time`, `wa_brief_night_enabled`, `wa_brief_night_time`, `wa_brief_send_to_owner_self`, `wa_brief_include_1030_attendance`

- [ ] **Step 1: Write the failing test in `tests/whatsapp-baileys-schema.ts`**

```ts
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'swk-wa-schema-'))
process.env.APP_SECRET = 'test-wa-schema-secret-0123456789abcdef'
process.env.DEMO_ENABLED = 'false'

async function main() {
  const pkg = JSON.parse(fs.readFileSync('package.json', 'utf8'))
  assert.ok(pkg.dependencies.baileys, 'baileys dependency installed')
  const { syncSchema } = await import('../src/server/schema')
  const { tableExists, columnsOf } = await import('../src/server/db')
  const { SETTING_DEFAULTS } = await import('../src/server/settings')
  const { schemaSql } = await import('../src/server/integrations/supabase')

  syncSchema()
  assert.equal(tableExists('wa_baileys_sessions'), true)
  assert.equal(tableExists('wa_baileys_auth_keys'), true)

  const waCols = new Set(columnsOf('whatsapp_messages').map(c => c.name))
  for (const col of ['session_id', 'owner_user_id', 'crm_synced', 'transport']) {
    assert.ok(waCols.has(col), `whatsapp_messages missing ${col}`)
  }

  assert.equal(SETTING_DEFAULTS.wa_baileys_enabled, true)
  assert.equal(SETTING_DEFAULTS.wa_baileys_max_active, 8)
  assert.equal(SETTING_DEFAULTS.wa_baileys_sleep_idle_personal, false)
  assert.equal(SETTING_DEFAULTS.wa_baileys_allow_automations, true)
  assert.equal(SETTING_DEFAULTS.wa_brief_morning_time, '08:30')
  assert.equal(SETTING_DEFAULTS.wa_brief_night_time, '20:30')
  assert.equal(SETTING_DEFAULTS.wa_brief_send_to_owner_self, true)

  const sbSql = schemaSql()
  assert.ok(!sbSql.includes('wa_baileys_auth_keys'), 'auth keys table must never be mirrored to Supabase')
  assert.ok(!sbSql.includes('value_enc'), 'encrypted columns must never be mirrored')
  console.log('whatsapp-baileys-schema OK')
}
main()
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node --import tsx tests/whatsapp-baileys-schema.ts`
Expected: FAIL (`AssertionError: baileys dependency installed`)

- [ ] **Step 3: Install official `baileys@^7.3.1` and verify resolved version >= 7.3.1**

Run: `npm install baileys@^7.3.1 && node -e "const v=require('./node_modules/baileys/package.json').version; console.log('baileys:', v); if(!/^7\.(?:[3-9]|\d{2,})\./.test(v)) process.exit(1)"`
Expected: prints `baileys: 7.3.1` (or newer `7.x`) and exits 0.

- [ ] **Step 4: Add migration `038_whatsapp_baileys_sessions` in `src/server/schema.ts`, new `whatsapp_messages` fields in `src/shared/entities/automation.ts`, and settings in `src/server/settings.ts` & `src/server/integrations/catalog.ts`**

- In `src/server/schema.ts` (append to `MIGRATIONS` right after `036_checkin_proof`): add `038_whatsapp_baileys_sessions` creating `wa_baileys_sessions` (with `ix_wa_baileys_owner` index) and `wa_baileys_auth_keys` matching Spec §5.1 verbatim.
- In `src/shared/entities/automation.ts` (`whatsapp_messages.fields`): add `I('session_id', 'Linked line', { hidden: true })`, `I('owner_user_id', 'Line owner', { hidden: true })`, `B('crm_synced', 'CRM synced', { default: true, hidden: true })`, `T('transport', 'Transport', { hidden: true })`.
- In `src/server/settings.ts` (`SETTING_DEFAULTS`): add the 10 `wa_baileys_*` and `wa_brief_*` keys with exact Spec §5.2 defaults.
- In `src/server/integrations/catalog.ts` (`whatsapp` section): add fields for `wa_baileys_enabled`, `wa_baileys_max_active`, `wa_baileys_sleep_idle_personal`, and `wa_baileys_allow_automations`.

- [ ] **Step 5: Run test and typecheck to verify pass**

Run: `node --import tsx tests/whatsapp-baileys-schema.ts && npm run typecheck`
Expected: `whatsapp-baileys-schema OK` and zero TypeScript errors.

- [ ] **Step 6: Commit**

```bash
git add package.json package-lock.json src/server/schema.ts src/shared/entities/automation.ts src/server/settings.ts src/server/integrations/catalog.ts tests/whatsapp-baileys-schema.ts
git commit -m "feat(whatsapp): add baileys v7 dependency, encrypted session schema & settings"
```

---

### Task 2: Encrypted DB Auth Store & Baileys v7 Session Manager

**Files:**
- Create: `src/server/integrations/whatsapp-baileys.ts`
- Modify: `src/server/integrations/whatsapp.ts:250-269` (extract and export `handleStaffCommand`)
- Modify: `src/server/index.ts:28-38`
- Test: `tests/whatsapp-baileys-engine.ts`

**Interfaces:**
- Consumes: `q`, `tx`, `inDemo` (`../db`), `encryptSecret`, `decryptSecret`, `getSetting` (`../settings`), `normalizePhone`, `findPartyByPhone`, `ownerNumbers` (`./whatsapp`), `leadByPhone` (`../ai/tools`), `lookupVaultMatchByPhone`, `getVaultLeadSecretsForServerMemory`, `scrubLeadSecretsFromText`, `VAULT_REF_PREFIX` (`../domain/lead-vault`), `isOwnerSwkUser`, `isAdminSwkUser` (`../staff-access`), `notify`, `notifyRole` (`../notify`), `QRCode` (`qrcode`)
- Produces:
  - From `src/server/integrations/whatsapp.ts`: `handleStaffCommand(text: string): Promise<string>`
  - From `src/server/integrations/whatsapp-baileys.ts`:
  - `type BaileysPrivacyMode = 'personal_crm' | 'company_full'`
  - `type BaileysSessionStatus = 'disconnected' | 'connecting' | 'qr' | 'connected' | 'sleeping' | 'logged_out' | 'error'`
  - `interface BaileysSessionRow` & `interface BaileysSessionView` (includes `qrDataUrl`, `qrExpiresAt`, `pairingCode`, `pairingExpiresAt`)
  - `useEncryptedDbAuthState(sessionId: number)`
  - `getOrCreateUserSession(userId: number, label?: string): BaileysSessionRow`
  - `getOrCreateCompanySession(label?: string): BaileysSessionRow`
  - `getSessionById(sessionId: number): BaileysSessionRow | null`
  - `getUserSession(userId: number): BaileysSessionRow | null`
  - `getSessionView(sessionId: number): BaileysSessionView | null`
  - `listAllSessions(): BaileysSessionView[]`
  - `findDedicatedCompanySession(): BaileysSessionRow | null` (connected or saved `slot_key = 'company'` or `is_company_default = 1` with `owner_user_id IS NULL`)
  - `findBriefSenderSession(): BaileysSessionRow | null`
  - `findOwnerConnectedSession(): BaileysSessionRow | null`
  - `connectSession(sessionId: number, opts?: { pairingPhone?: string }): Promise<BaileysSessionView>`
  - `disconnectSession(sessionId: number, opts?: { logout?: boolean; sleep?: boolean }): Promise<BaileysSessionView | null>`
  - `updateSessionConfig(sessionId: number, patch: Partial<Pick<BaileysSessionRow, 'label' | 'privacy_mode' | 'mode_locked' | 'is_company_default' | 'is_brief_sender'>>): BaileysSessionRow`
  - `sendViaBaileys(sessionId: number, toDigits: string, text: string, opts?: { trackBotEcho?: boolean }): Promise<{ ok: boolean; messageId?: string; error?: string }>`
  - `bootBaileysSessions(): Promise<void>`
  - `shutdownBaileysSessions(): Promise<void>`
  - `setBaileysFactoryForTest(factory: BaileysSocketFactory | null): void`

- [ ] **Step 1: Write the failing test in `tests/whatsapp-baileys-engine.ts`**

Create `tests/whatsapp-baileys-engine.ts` with a mock Baileys socket factory testing ALL engine requirements + Review Focus #1, #2, #3, #5:
- Encrypted DB auth round-trip: `saveCreds()` + `keys.set()` writes AES-256-GCM ciphertext (`enc:v1:...`) to `wa_baileys_auth_keys` (plaintext secret never stored); reload restores exact `Uint8Array`/Buffer values.
- Corrupted/rotated `APP_SECRET` handling (Review Focus #2): corrupting `value_enc` for `creds` makes `connectSession()` mark `status = 'error'` cleanly without crashing.
- QR Data URL generation (`data:image/png;base64,...`) & Pairing Code (`requestPairingCode`) + concurrent `connectSession()` calls serialize/coalesce to a single socket (Review Focus #5).
- Demo workspace guard: inside `runInDb(demoDb, ...)` `connectSession()` rejects without opening a socket.
- Runtime LRU standby cap (`wa_baileys_max_active = 2`): connecting Owner (pinned) + Staff A (`personal_crm`) + Staff B (`personal_crm`) automatically transitions Staff A to `'sleeping'` (preserving DB keys) and lets Staff B connect; calling `sendViaBaileys` for Staff A wakes Staff A automatically; if all slots are pinned (`company` + Owner), connecting a 3rd pinned line throws HTTP 429.
- Anti-ban outbound rate throttle: 21st immediate send within 1 minute on the same session returns `{ ok: false, error: /rate limit/i }`.
- Inbound filtering & LID normalization (Review Focus #1): `@g.us`, `status@broadcast`, `@newsletter` ignored; `@lid` with `remoteJidAlt: '971501234567@s.whatsapp.net'` resolves to `971501234567` and matches a Lead stored as `050 123 4567`.
- Privacy & immutability: on a `personal_crm` line, an unknown sender stores `crm_synced = 0` and creates NO lead (even with `wa_auto_leads = true`), while an existing CRM lead stores `crm_synced = 1`; later switching that session to `company_full` leaves the old row `crm_synced = 0` while new messages store `crm_synced = 1`.
- Vault intercept scope: a Vault Lead texting a `personal_crm` session (including Owner's personal phone) is NOT masked to `vault:VL-xxxx` and does NOT notify the assigned sales agent; texting a `company_full` / `'company'` session IS intercepted and masked to `vault:VL-xxxx`.
- Owner self-chat commands & echo loop protection (Review Focus #3): Owner texting a plain personal note (`"Buy milk"`) in self-chat does NOT trigger a bot reply; texting `"leads"` triggers a single reply; echoing the bot's own `wa_message_id` back as `fromMe: true` does NOT trigger a second reply.

- [ ] **Step 2: Run test to verify it fails**

Run: `node --import tsx tests/whatsapp-baileys-engine.ts`
Expected: FAIL (`Cannot find module '../src/server/integrations/whatsapp-baileys'`)

- [ ] **Step 3: Extract `handleStaffCommand(text: string)` in `src/server/integrations/whatsapp.ts`, implement `src/server/integrations/whatsapp-baileys.ts`, and hook boot/shutdown in `src/server/index.ts`**

- In `src/server/integrations/whatsapp.ts`: extract the existing staff command handler (`help`, `report`, `overdue`, `leads`, `deal`, `task`, Jarvis fallback) into an exported `handleStaffCommand(text: string): Promise<string>` and call it from `onMessage`.
- Implement `useEncryptedDbAuthState(sessionId)` using `BufferJSON` from `baileys` + `encryptSecret`/`decryptSecret` + `makeCacheableSignalKeyStore`, handling corrupted `creds` decryption gracefully (marking `status = 'error'`).
- Implement `connectSession` with per-session in-flight promise map (coalescing rapid double-clicks), 2-minute QR timeout timer, QR PNG Data URL via `QRCode.toDataURL`, Pairing Code via `sock.requestPairingCode`, and LRU standby eviction of oldest non-pinned `personal_crm` session when active count >= `wa_baileys_max_active`.
- Implement `handleBaileysUpsert` with group/broadcast/newsletter filtering, Baileys v7 LID resolution (`remoteJidAlt` / `lidMapping`), dedupe by `(session_id, wa_message_id)`, recent `botSentIds` bounded Set (max 500) to prevent self-chat echo loops, Company-only Vault Lead interception, ingestion-time immutable `crm_synced`, and `company_full`-only `wa_auto_leads`/`wa_customer_bot`.
- Implement per-session token bucket (20 msgs/min, burst 5) in `sendViaBaileys`, plus wake-from-`sleeping` support.
- In `src/server/index.ts`: call `void (await import('./integrations/whatsapp-baileys')).bootBaileysSessions().catch(...)` after `app.listen(...)`, and await `shutdownBaileysSessions()` inside `shutdown(...)` before `db.close()`.

- [ ] **Step 4: Run test and typecheck to verify pass**

Run: `node --import tsx tests/whatsapp-baileys-engine.ts && npm run typecheck`
Expected: all assertions PASS and zero TypeScript errors.

- [ ] **Step 5: Commit**

```bash
git add src/server/integrations/whatsapp.ts src/server/integrations/whatsapp-baileys.ts src/server/index.ts tests/whatsapp-baileys-engine.ts
git commit -m "feat(whatsapp): implement encrypted Baileys v7 session manager & inbound handler"
```

---

### Task 3: Unified Outbound Transport Routing, Vault Zero-Leak & SQL/RBAC Privacy Isolation

**Files:**
- Modify: `src/server/integrations/whatsapp.ts:26-110,250-334`
- Modify: `src/server/domain/lead-vault.ts:443-463,1408-1440`
- Modify: `src/server/domain/deal-scope.ts:34,55-95`
- Modify: `src/server/routes/pbx.ts:30,725,777-791,921-925`
- Modify: `src/server/domain/crm-vault.ts:17,814,1336`
- Modify: `src/server/domain/followups.ts:122`
- Test: `tests/whatsapp-baileys-routing.ts`

**Interfaces:**
- Consumes: `whatsapp-baileys.ts` (`sendViaBaileys`, `findDedicatedCompanySession`, `findBriefSenderSession`, `findOwnerConnectedSession`, `getUserSession`, `getSessionById`)
- Produces (exported from `src/server/integrations/whatsapp.ts`):
  - `type WhatsAppTransportScope = 'default' | 'company_only' | 'owner_briefing'`
  - `sendWhatsApp(toRaw: string, text: string, opts?: SendOpts & { tpl?: string; sessionId?: number | null; userId?: number | null; transportScope?: WhatsAppTransportScope }): Promise<{ ok: boolean; error?: string; transport?: 'cloud_api' | 'baileys'; sessionId?: number | null }>`
  - `waConfigured(): boolean` (strictly Meta Cloud API)
  - `waCompanyRelayConfigured(): boolean` (Cloud API OR connected dedicated Company Baileys SIM)
  - `waAnyConfigured(userId?: number): boolean`
  - `deliverToOwners(text: string, opts?: { origin?: string; tpl?: string; name?: string }): Promise<{ ok: boolean; sentTo: string[]; transport: string | null; errors: string[] }>`
  - `handleStaffCommand(text: string, fromDigits: string): Promise<string>` (reused by both Cloud API webhook and Baileys inbound handler; includes `morning` and `night` triggers)
  - `CONFIDENTIAL_WA_ORIGINS: readonly string[]` (`['morning_briefing', 'night_briefing', 'attendance_1030', 'daily report', 'staff', 'staff command']`)

- [ ] **Step 1: Write the failing test in `tests/whatsapp-baileys-routing.ts`**

Write `tests/whatsapp-baileys-routing.ts` testing:
- `sendWhatsApp(..., { transportScope: 'company_only' })` with ONLY Owner's personal Baileys line or a staff member's `company_full` SIM connected returns `{ ok: false }` (NEVER sends from Owner's phone or a staff member's SIM).
- Connecting the dedicated `'company'` slot makes `waCompanyRelayConfigured() === true`, allows blind Vault sends (`transportScope: 'company_only'`), and allows `overdueReminders()` / `notifyMilestone()` to deliver over that dedicated Company SIM (while `waConfigured()` remains `false`).
- `stampExistingCommsForVaultLead()` masks existing Cloud API and `company_full` rows for a newly vaulted phone number, while leaving `personal_crm` rows (including Owner's private chat with that number) untouched.
- `/api/e/whatsapp_messages` (via `listRecords` / `app.inject`) enforces:
  - Staff A's `crm_synced = 0` row is invisible to Owner, Admin, Manager Haseeb, Independent Rex, and Staff B.
  - Owner's `morning_briefing` / `night_briefing` / `staff command` rows are visible to Owner & Admin ONLY (invisible to Manager Haseeb, Independent Rex, HR, Office Admin, and Restricted Staff).
  - Manager Haseeb never sees Owner Shabib's or Independent Rex's client rows (`tests/role-visibility.ts` still passes).

- [ ] **Step 2: Run test to verify it fails**

Run: `node --import tsx tests/whatsapp-baileys-routing.ts`
Expected: FAIL (`waCompanyRelayConfigured is not a function` / privacy assertions fail)

- [ ] **Step 3: Implement routing, Vault skip, and SQL/CRUD isolation**

- In `src/server/integrations/whatsapp.ts`:
  - Export `CONFIDENTIAL_WA_ORIGINS`, `waCompanyRelayConfigured()`, `waAnyConfigured(userId?)`, `deliverToOwners(text, opts)`, and `handleStaffCommand(text, fromDigits)`.
  - Update `sendWhatsApp()` to enforce exact Spec §5.4 transport precedence (`sessionId` -> `company_only` -> `owner_briefing` -> `default`), recording `session_id`, `owner_user_id`, `crm_synced`, and `transport` on every inserted `whatsapp_messages` row.
  - Update `messageOwners()` to call `deliverToOwners()`; update `overdueReminders()` and `notifyMilestone()` to check `waConfigured() || (getSetting('wa_baileys_allow_automations') && waCompanyRelayConfigured())`, send with `transportScope: 'company_only'`, and pace Baileys sends (1.5s gap when non-test).
- In `src/server/domain/lead-vault.ts`:
  - In `stampExistingCommsForVaultLead()` (`:443`): filter `SELECT w.id, w.wa_id FROM whatsapp_messages w LEFT JOIN wa_baileys_sessions s ON s.id = w.session_id WHERE w.deleted_at IS NULL AND w.wa_id NOT LIKE 'vault:%' AND (w.session_id IS NULL OR s.slot_key = 'company' OR s.privacy_mode = 'company_full')`.
  - In `sanitizeCrudRowsForVault()` (`:1408`): enforce `crm_synced = 0` private-row filtering (only `owner_user_id === user.id`) and `CONFIDENTIAL_WA_ORIGINS` Owner/Admin-only filtering even before the `isLeadVaultCustodian` short-circuit (so Owner still cannot read another user's `crm_synced = 0` rows via `/api/e/whatsapp_messages`).
- In `src/server/domain/deal-scope.ts`:
  - In `condition(user, 'whatsapp_messages')`: append privacy + confidentiality SQL clauses:
    - Always enforce `(owner_user_id = ${uid} OR COALESCE(crm_synced, 1) = 1)` for ALL users (including `mode === 'all'` — note return a SQL predicate for `whatsapp_messages` even when `mode === 'all'`!).
    - For non-Owner/non-Admin users (`!isOwnerSwkUser(user) && !isAdminSwkUser(user)`): exclude `CONFIDENTIAL_WA_ORIGINS` (`COALESCE(origin, '') NOT IN (...)`).
    - For Manager (`mode === 'team'`): also exclude rows where `owner_user_id IN (${list(outside)})` (Owner Shabib & Independent Rex).
- In `src/server/routes/pbx.ts`, `src/server/domain/crm-vault.ts`, `src/server/domain/followups.ts`:
  - Pass `transportScope: 'company_only'` to blind Vault sends & automated draft sends; use `waCompanyRelayConfigured()` for `whatsapp_configured` / `whatsapp_relay_configured`.
  - In `pbx.ts:777` (Vault history): keep `WHERE deleted_at IS NULL AND wa_id = ?` (safe because Task 2 & `stampExistingCommsForVaultLead` ensure `vault:*` rows only come from Cloud API / Company lines).

- [ ] **Step 4: Run tests to verify pass (including `tests/role-visibility.ts` & `tests/zero-leak-superapp.ts`)**

Run: `node --import tsx tests/whatsapp-baileys-routing.ts && node --import tsx tests/role-visibility.ts && npm run typecheck`
Expected: all PASS with zero TypeScript errors.

- [ ] **Step 5: Commit**

```bash
git add src/server/integrations/whatsapp.ts src/server/domain/lead-vault.ts src/server/domain/deal-scope.ts src/server/routes/pbx.ts src/server/domain/crm-vault.ts src/server/domain/followups.ts tests/whatsapp-baileys-routing.ts
git commit -m "feat(whatsapp): add scoped transport routing, Vault protection & SQL privacy isolation"
```

---

### Task 4: 2x Daily Complete Company Briefings (Morning & Night) & Scheduler Consolidation

**Files:**
- Create: `src/server/integrations/owner-briefings.ts`
- Modify: `src/server/scheduler.ts:75-85`
- Modify: `src/server/routes/swk-ops.ts:6,129-156,220-230`
- Modify: `src/server/integrations/whatsapp.ts` (`handleStaffCommand` `morning`/`night` cases)
- Test: `tests/whatsapp-owner-briefings.ts`

**Interfaces:**
- Consumes: `q` (`../db`), `getSetting`, `setSettings` (`../settings`), `todayStr`, `addDays`, `r2` (`../util`), `businessSnapshot` (`./snapshot`), `deliverToOwners`, `ownerNumbers` (`./whatsapp`), `findBriefSenderSession`, `findDedicatedCompanySession`, `findOwnerConnectedSession` (`./whatsapp-baileys`), `ownerDecisionCounts`, `notifyLeadership`, `waitingToday` (`../routes/swk-ops`), `isExemptFromOperationalTracking` (`../staff-access`), `computeDubaiShiftInfo` (`../../shared/dates`)
- Produces (exported from `src/server/integrations/owner-briefings.ts`):
  - `type BriefKind = 'morning' | 'night'`
  - `buildOwnerMorningBrief(day?: string): { text: string; date: string; metrics: Record<string, any> }`
  - `buildOwnerNightBrief(day?: string): { text: string; date: string; metrics: Record<string, any> }`
  - `sendOwnerCompleteBrief(kind: BriefKind, opts?: { manual?: boolean; day?: string }): Promise<{ ok: boolean; kind: BriefKind; date: string; sentTo: string[]; transport: string | null; errors: string[]; text: string }>`
  - `getBriefingsConfig(): { morning_enabled: boolean; morning_time: string; night_enabled: boolean; night_time: string; send_to_owner_self: boolean; include_1030_attendance: boolean; allow_baileys_automations: boolean; owner_numbers: string; resolved_sender: string | null; resolved_recipients: string[]; morning_preview: string; night_preview: string }`
  - `updateBriefingsConfig(patch: BriefingsConfigPatch): ReturnType<typeof getBriefingsConfig>`

- [ ] **Step 1: Write the failing test in `tests/whatsapp-owner-briefings.ts`**

Write `tests/whatsapp-owner-briefings.ts` testing:
- **Empty Day-1 DB test (Review Focus #4):** on a freshly seeded DB with zero leads/deals/invoices/attendance/reports, `buildOwnerMorningBrief()` and `buildOwnerNightBrief()` succeed with zero `NaN` or `undefined` in output text.
- **Populated company metrics test:** seed Off-Plan/Secondary/Leasing deals, New leads, open enquiries (>1h old), scheduled & completed viewings, today's attendance (on-time, late, absent — verifying Owner/Admin/Rex excluded), submitted vs missing `daily_reports`, posted invoice, receipt, supplier payment, and pending Owner approval; verify `buildOwnerMorningBrief()` contains all 7 Spec §5.6 Morning sections and `buildOwnerNightBrief()` contains all 7 Spec §5.6 Night sections with exact counts and missing staff names.
- **Owner *"Message Yourself"* delivery:** with `wa_owner_numbers = ''` and ONLY Owner Shabib's Baileys session connected (`971501000001`), `sendOwnerCompleteBrief('morning')`, `sendOwnerCompleteBrief('night')`, and `sendOwner1030AttendanceReport()` all deliver to `971501000001` via Owner's linked Baileys session.
- **Scheduler deduplication:** calling `oncePerDayPersistent('wa-complete-morning', day)` twice returns `true` then `false`; calling `handleStaffCommand('morning', ...)` and `handleStaffCommand('night', ...)` returns the respective complete briefs.

- [ ] **Step 2: Run test to verify it fails**

Run: `node --import tsx tests/whatsapp-owner-briefings.ts`
Expected: FAIL (`Cannot find module '../src/server/integrations/owner-briefings'`)

- [ ] **Step 3: Implement `src/server/integrations/owner-briefings.ts` and wire `scheduler.ts` & `swk-ops.ts`**

- Implement `buildOwnerMorningBrief(day?)` and `buildOwnerNightBrief(day?)` using SQLite+Postgres-compatible SQL (`dubai_day(...)`, `todayStr()`, `addDays()`, `COALESCE`), keeping output crisp and readable (~1,200–2,200 chars, splitting cleanly only if >3,800 chars).
- Export `ownerDecisionCounts`, `notifyLeadership`, `waitingToday` from `src/server/routes/swk-ops.ts` (or extract into shared helper to avoid circular imports cleanly).
- In `src/server/routes/swk-ops.ts`: make `sendOwnerMorningBriefing()` delegate to `sendOwnerCompleteBrief('morning')` (preserving return shape `{ ok, text, sentTo, briefing }`), and update `sendOwner1030AttendanceReport()` to send via `deliverToOwners(text, { origin: 'attendance_1030', name: 'Shabib Siraj' })`.
- In `src/server/scheduler.ts`: replace the old `07:30` `wa-report` + `08:30` `swk-morning-brief` calls with:
  - Morning Complete Brief (`wa_brief_morning_enabled`, window `morningTime .. '12:00'`, key `'wa-complete-morning'`).
  - Night Complete Brief (`wa_brief_night_enabled`, window `nightTime .. '23:55'`, key `'wa-complete-night'`).
  - 10:30 Attendance Report gated by `!officeClosed && getSetting('wa_brief_include_1030_attendance')`.
- In `src/server/integrations/whatsapp.ts` (`handleStaffCommand`): wire `morning` → `buildOwnerMorningBrief().text` and `night` → `buildOwnerNightBrief().text`.

- [ ] **Step 4: Run test and typecheck to verify pass**

Run: `node --import tsx tests/whatsapp-owner-briefings.ts && npm run typecheck`
Expected: PASS and zero TypeScript errors.

- [ ] **Step 5: Commit**

```bash
git add src/server/integrations/owner-briefings.ts src/server/scheduler.ts src/server/routes/swk-ops.ts src/server/integrations/whatsapp.ts tests/whatsapp-owner-briefings.ts
git commit -m "feat(whatsapp): add Morning & Night Complete Company Briefings with Owner self-chat delivery"
```

---

### Task 5: Baileys, Briefings & Multi-Scope Inbox API Routes + RBAC Matrix Integration

**Files:**
- Create: `src/server/routes/whatsapp-baileys.ts`
- Modify: `src/server/app.ts:293,335-341`
- Modify: `src/server/lib/rbac-enforce.ts:61-68`
- Modify: `src/server/routes/integrations.ts:495-594`
- Modify: `src/server/routes/inside-app.ts:476-567`
- Test: `tests/whatsapp-baileys.ts`

**Interfaces:**
- Consumes: `whatsapp-baileys.ts`, `owner-briefings.ts`, `whatsapp.ts`, `deal-scope.ts` (`recordScopeSql`), `lead-vault.ts`, `staff-access.ts` (`isOwnerSwkUser`, `isAdminSwkUser`, `isManagerSwkUser`, `OWNER_EMAILS`, `INDEPENDENT_EMAILS`)
- Produces HTTP endpoints:
  - `GET /api/whatsapp/baileys/status`
  - `POST /api/whatsapp/baileys/connect` (rate limit 10/min)
  - `POST /api/whatsapp/baileys/disconnect`
  - `PATCH /api/whatsapp/baileys/session/:id`
  - `POST /api/whatsapp/baileys/sync-thread`
  - `GET /api/whatsapp/briefings/config`
  - `PUT /api/whatsapp/briefings/config`
  - `POST /api/whatsapp/briefings/send-now` (rate limit 6/min)
  - Extended `GET /api/whatsapp/threads?scope=mine|company|session:<id>`, `GET /api/whatsapp/thread/:waId?scope=...`, `POST /api/whatsapp/send` (accepts optional `scope`, `session_id`)
  - Extended `GET /api/inside/whatsapp/threads`, `GET /api/inside/whatsapp/thread/:waId`, `POST /api/inside/whatsapp/send` (with unscoped backwards compatibility for existing `mobile-inside` APKs)

- [ ] **Step 1: Write the failing end-to-end API test in `tests/whatsapp-baileys.ts`**

Using Fastify `app.inject()` across 7 real roles (Owner Shabib, Admin, Manager Haseeb, Independent Rex, Restricted Staff Fareed & Talha, and a Client Portal user):
- Client Portal user receives `403` on all `/api/whatsapp/baileys/*` and `/api/whatsapp/briefings/*` endpoints.
- Restricted Staff (Fareed) links his own phone (`POST /api/whatsapp/baileys/connect`), sees QR data URL, receives a private chat (non-CRM) and a CRM lead chat, views both in `GET /api/whatsapp/threads?scope=mine`, and sends a reply via `POST /api/whatsapp/send` with `{ scope: 'mine', ... }` WITHOUT needing `crm:edit`.
- Even if Owner switches off `crm.whatsapp` for Restricted Staff in the RBAC Matrix, Fareed can still access `/api/whatsapp/baileys/status` and `?scope=mine`, while `scope=company` returns `403`.
- Owner & Admin & Manager Haseeb querying `scope=company` see Fareed's CRM-matched chat (annotated with source line badge) and NEVER see Fareed's private non-CRM chat.
- Fareed calls `POST /api/whatsapp/baileys/sync-thread` for a late-created lead; that thread then appears in CRM oversight.
- Owner locks Talha's line to `company_full` (`PATCH /api/whatsapp/baileys/session/:id` with `{ privacy_mode: 'company_full', mode_locked: true }`); Talha gets `403` attempting to change `privacy_mode` back to `personal_crm`.
- Owner/Admin inspecting `scope=session:<talhaId>` can BOTH read AND send a reply (`POST /api/whatsapp/send` with `{ session_id: talhaId }`), creating an audit log entry; Manager Haseeb can read `scope=session:<talhaId>` (since Talha is managed by Haseeb) and gets `403` attempting to send from Talha's SIM; Manager Haseeb gets `403` attempting to open Owner Shabib's or Independent Rex's session!
- Owner/Admin validates `PUT /api/whatsapp/briefings/config` rejects invalid times (`morning_time: '25:99'` or `'18:00'` → `400`, Review Focus #5), accepts valid `'08:15'` / `'20:45'`, and `POST /api/whatsapp/briefings/send-now` sends both `'morning'` and `'night'` briefs while non-Owner/Admin receives `403`.
- Unscoped `GET /api/inside/whatsapp/threads` & `POST /api/inside/whatsapp/send` (simulating shipped `mobile-inside` APK) preserve assigned Vault Lead & CRM behavior without breaking.

- [ ] **Step 2: Run test to verify it fails**

Run: `node --import tsx tests/whatsapp-baileys.ts`
Expected: FAIL (`404 Not found` on `/api/whatsapp/baileys/status`)

- [ ] **Step 3: Implement `src/server/routes/whatsapp-baileys.ts` and update `app.ts`, `rbac-enforce.ts`, `integrations.ts`, `inside-app.ts`**

- Create `src/server/routes/whatsapp-baileys.ts` implementing all 8 routes with Zod validation (`HH:MM` morning range `05:00..11:30`, night range `17:00..23:30`), strict role/ownership checks, audit logging on Owner/Admin mode lock & briefing config changes, and staff in-app notification when Owner/Admin changes their SIM mode.
- Register `import('./routes/whatsapp-baileys')` in `src/server/app.ts`.
- In `src/server/lib/rbac-enforce.ts` (`assertRbacAllowsRequest(user, method, path, fullUrl?)`) and `src/server/app.ts:293`: pass `req.url` as `fullUrl`; allow `/api/whatsapp/baileys`*, `/api/whatsapp/briefings`*, and `/api/whatsapp/*` requests with `?scope=mine` (or body `scope === 'mine'` handled safely by allowing `/api/whatsapp/baileys` + `/api/whatsapp/my/*` or checking `scope=mine` query) so `crm.whatsapp` matrix toggle gates Company CRM WhatsApp without breaking personal linking.
- Update `src/server/routes/integrations.ts` (`GET /api/whatsapp/threads`, `GET /api/whatsapp/thread/:waId`, `POST /api/whatsapp/send`) and `src/server/routes/inside-app.ts` (`/api/inside/whatsapp/*`) to support `scope=mine | company | session:<id>`, enforce `deal-scope.ts` + `CONFIDENTIAL_WA_ORIGINS` + Vault masking, annotate `scope=company` rows with `line_label` / `session_id` / `crm_synced`, allow Owner/Admin replies on `company_full` SIMs (`audit(...)`), enforce Manager view-only on managed staff `company_full` SIMs (and block Owner/Rex sessions), and preserve unscoped `/api/inside/whatsapp/*` behavior for shipped `mobile-inside` APKs.

- [ ] **Step 4: Run tests to verify pass**

Run: `node --import tsx tests/whatsapp-baileys.ts && node --import tsx tests/access-matrix.ts && node --import tsx tests/role-visibility.ts && npm run typecheck`
Expected: all PASS with zero TypeScript errors.

- [ ] **Step 5: Commit**

```bash
git add src/server/routes/whatsapp-baileys.ts src/server/app.ts src/server/lib/rbac-enforce.ts src/server/routes/integrations.ts src/server/routes/inside-app.ts tests/whatsapp-baileys.ts
git commit -m "feat(whatsapp): add Baileys linking, Owner briefings & multi-scope inbox API routes"
```

---

### Task 6: Frontend UI (`WhatsAppLinkManager`, `/whatsapp`, `/inside`), Restricted Staff Route Access & Full Verification

**Files:**
- Modify: `src/shared/access.ts:95-153`
- Modify: `src/web/App.tsx:499`
- Create: `src/web/components/WhatsAppLinkManager.tsx`
- Modify: `src/web/pages/WhatsAppPage.tsx`
- Modify: `src/web/pages/inside/ExternalLinesPanels.tsx:21-249`
- Modify: `tests/run-all.sh:12,26`

**Interfaces:**
- Consumes: All endpoints from Task 5 (`/api/whatsapp/baileys/*`, `/api/whatsapp/briefings/*`, `/api/whatsapp/threads?scope=...`, `/api/whatsapp/thread/:waId?scope=...`, `/api/whatsapp/send`, `/api/inside/whatsapp/*`) and `useMeta()` (`can`, `me`)
- Produces:
  - `<WhatsAppLinkManager />` exporting `WhatsAppConnectionBar`, `WhatsAppConnectModal`, `OwnerBriefingsModal` (or unified controlled component) usable inside both `WhatsAppPage.tsx` and `InsideWhatsAppPanel`
  - Accessible `/whatsapp` route for all staff (including Restricted Staff) scoped cleanly to their permitted tabs

- [ ] **Step 1: Update `src/shared/access.ts` and `src/web/App.tsx`**

- Add `'/whatsapp'` to `exactAllowed` in `isAllowedPathForRestrictedStaff` (`src/shared/access.ts`).
- Change `<Route path="/whatsapp" element={<Guard module="crm"><WhatsAppPage /></Guard>} />` in `src/web/App.tsx` to `<Route path="/whatsapp" element={<StaffGuard><WhatsAppPage /></StaffGuard>} />`.

- [ ] **Step 2: Create `src/web/components/WhatsAppLinkManager.tsx`**

Build clean, responsive UI matching SWK OS light/dark theme tokens (`--bw-*`, `card`, `btn`, `badge`, `input`) without importing any server-only module (`tests/client-leak.ts` clean):
- **Connection Bar:** displays caller's live status pill (`Connected · +971 5X…`, `Standby (auto-resumes on open)`, `Connecting…`, `Not linked`), privacy badge (`Personal SIM · CRM sync` vs `Company SIM · Full Owner visibility` + lock icon if `mode_locked`), **Connect My WhatsApp (QR)** / **Manage** button, and (for Owner/Admin) **Owner Briefings (2x Daily) & Team SIMs** button.
- **Connect / Manage Modal:**
  - Tab 1: **Scan QR Code** — displays live PNG QR code (`qrDataUrl`), auto-polls `GET /api/whatsapp/baileys/status` every 2.5s while status is `connecting`/`qr`, 3-step phone instructions (*WhatsApp → Settings → Linked Devices → Link a Device*), and Refresh QR button.
  - Tab 2: **Link with Phone Number** — phone input (`9715XXXXXXXX`) → **Get 8-Digit Code** → large copyable code (`XXXX-XXXX`) with copy toast.
  - **SIM Mode Cards:** *Personal SIM (Private + CRM Client Sync)* vs *Company SIM (Full Owner Visibility)* (disabled with lock explanation if `mode_locked && !isOwnerOrAdmin`).
  - **Actions:** Reconnect, Disconnect, Unlink Device (with confirmation).
- **Owner Briefings & Team Lines Modal (Owner & Admin only):**
  - **2x Daily Complete Company Briefs:** Morning toggle + time (`08:30`), Night toggle + time (`20:30`), 10:30 Attendance toggle, *"Send directly to my linked WhatsApp (Message Yourself)"* toggle, *"Allow automated client reminders on Dedicated Company SIM"* toggle, extra Owner/Manager numbers input, collapsible **Preview Morning Brief** / **Preview Night Brief**, **Save Settings**, **Send Morning Brief Now**, and **Send Night Brief Now** buttons with instant delivery feedback.
  - **Linked Team & Company SIMs Table:** dedicated **Company Desk SIM** row (+ **Link Shared Company SIM (QR)** button) + every staff member's linked line with status badge, SIM mode selector, **Lock Mode** checkbox, **Brief Sender** / **Company Default** toggles, **Open Inbox**, and **Unlink**.

- [ ] **Step 3: Integrate `<WhatsAppLinkManager />` and multi-scope inbox into `src/web/pages/WhatsAppPage.tsx` and `src/web/pages/inside/ExternalLinesPanels.tsx`**

- Add scope switcher above thread list:
  - **My WhatsApp** (`scope=mine`) — default when caller has a linked phone or lacks `crm:view`.
  - **Company & CRM** (`scope=company`) — shown when `can('crm', 'view')` or user has Vault threads.
  - **Team Company SIMs** dropdown — shown for Owner, Admin (view & reply), and Manager (view-only on managed staff's `company_full` lines).
- Show per-bubble line source badge on merged `scope=company` conversations.
- On `scope=mine` for a `personal_crm` thread where `crm_synced === false`, show an optional **"Sync to CRM"** button calling `POST /api/whatsapp/baileys/sync-thread`.
- When Manager inspects a staff member's `company_full` SIM (`canReply === false`), replace the composer with a clear read-only oversight notice.

- [ ] **Step 4: Register new test suites in `tests/run-all.sh` and run full verification**

- Add `whatsapp-baileys-schema whatsapp-baileys-engine whatsapp-baileys-routing whatsapp-owner-briefings whatsapp-baileys` to the domain suite list in `tests/run-all.sh`.
- Run all checks:
  1. `npm run typecheck`
  2. `npm run build`
  3. `node --import tsx tests/whatsapp-baileys-schema.ts`
  4. `node --import tsx tests/whatsapp-baileys-engine.ts`
  5. `node --import tsx tests/whatsapp-baileys-routing.ts`
  6. `node --import tsx tests/whatsapp-owner-briefings.ts`
  7. `node --import tsx tests/whatsapp-baileys.ts`
  8. `node --import tsx tests/client-leak.ts`
  9. `node --import tsx tests/role-visibility.ts`
  10. `node --import tsx tests/zero-leak-superapp.ts`
  11. `node --import tsx tests/access-matrix.ts`
  12. `node --import tsx tests/pbx-inside-vault.ts`
- Expected: ALL pass with zero errors and clean production build (`dist/web` + `dist/server/index.mjs`).

- [ ] **Step 5: Commit**

```bash
git add src/shared/access.ts src/web/App.tsx src/web/components/WhatsAppLinkManager.tsx src/web/pages/WhatsAppPage.tsx src/web/pages/inside/ExternalLinesPanels.tsx tests/run-all.sh
git commit -m "feat(whatsapp): add QR/Pairing UI, Owner 2x Briefings panel & multi-scope inbox"
```
