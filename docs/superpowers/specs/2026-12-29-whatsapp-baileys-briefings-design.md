# SWK OS — Embedded WhatsApp QR Bridge (Baileys v7) & 2x Daily Complete Owner Briefings

**Date:** 2026-12-29
**Status:** Ready for Owner Approval
**Author:** SWK OS Engineering

---

## 1. Intent & Why

SWK Properties LLC wants **effortless, \$0/month WhatsApp connectivity inside SWK OS** for the Owner (`shabib@swk.properties`) and all staff — using their existing personal or Business WhatsApp phones via Linked Devices QR code (or 8-digit phone Pairing Code), with no Meta BSP subscription, no per-message fees, no 24-hour reply window, and no template approvals.

Equally critical: the **Owner must automatically receive two complete company briefings every day on WhatsApp (Morning and Night)** covering the entire operation (pipelines, leads & enquiries, attendance, daily staff reports, viewings, deals, finance/cash/AR/AP, compliance/expiries, and pending Owner decisions) — working out of the box even if only a single phone (the Owner’s own WhatsApp) is linked.

---

## 2. Goals, Non-Goals & Anti-Goals

### Goals
1. **Self-Service QR & Pairing-Code Linking:** Owner and every staff member (including Restricted Staff, HR, Office Admin, Independent, Manager) can click **Connect My WhatsApp** in SWK OS (`/whatsapp` and `/inside`), scan a QR code (or enter an 8-digit pairing code on mobile), and keep using WhatsApp normally on their phone.
2. **Dual Privacy Modes Per Linked Line:**
   - **`personal_crm` (Personal SIM — Private + CRM Client Sync, default):** Each user sees only their own 1-to-1 chats inside SWK OS. Groups, broadcasts, and newsletters are ignored. Only messages whose phone number matches an existing SWK Lead, Contact, or Party at ingestion (or explicitly opted in by the user via *"Sync this chat to CRM"*) are marked `crm_synced = 1` and surfaced in CRM oversight. Personal/family chats stay strictly private to that user forever.
   - **`company_full` (Company SIM — Full Owner Visibility):** Owner and Admin can view all 1-to-1 chats on that linked line **and send replies directly from that staff member’s Company SIM** (User Decision). Owner/Admin can set and lock (`mode_locked = 1`) company-issued SIMs to `company_full` so staff cannot downgrade them to private.
   - **Dedicated Shared Company Slot (`slot_key = 'company'`):** Owner/Admin can link a dedicated company desk phone (`owner_user_id = NULL`, `privacy_mode = 'company_full'`) for blind Vault messaging, company CRM replies, and automated client reminders/milestones.
3. **2x Daily Complete Company Briefs (Morning & Night):**
   - Automated **Morning Complete Brief** (default `08:30` Dubai) and **Night Complete Brief** (default `20:30` Dubai), both editable in Owner/Admin settings.
   - Works even when only the Owner’s own phone is linked (delivers directly to the Owner’s own WhatsApp *"Message Yourself"* chat), or from a linked company/briefing line to all configured Owner/Manager numbers.
   - Includes **Preview**, **Send Morning Brief Now**, and **Send Night Brief Now** buttons for Owner/Admin.
4. **Coexistence With Existing Features & Automated Client Reminders:**
   - Keeps the existing Meta Cloud API integration (`src/server/integrations/whatsapp.ts`) intact.
   - Allows automated client reminders (`overdueReminders`, `notifyMilestone`, follow-up drafts) to send over a **dedicated Company Baileys SIM** when Cloud API is not configured (User Decision — never over personal phones or individual staff SIMs).
   - Preserves **Leads Vault Zero-Leak** masking (`vault:VL-xxxx`), **Owner/Independent role isolation** (`tests/role-visibility.ts`), and backwards-compatibility for already-shipped `mobile-inside` APKs.
5. **Security & Low-RAM Stability:**
   - Official patched WhiskeySockets `baileys@^7.3.1` (includes Dec 2026 fixes for LID poisoning `GHSA-gr39-hf76-ppfv`, retry leaks `GHSA-x2pr-g2wh-m7pq`, log key leaks `GHSA-pp2h-42hr-fw78`, and Noise cert verification).
   - All Baileys credentials and Signal keys encrypted at rest with AES-256-GCM (`encryptSecret`/`decryptSecret` via `APP_SECRET`) inside SWK OS’s primary database (SQLite + Supabase PostgreSQL), surviving Docker rebuilds without re-scanning QR codes.
   - Built-in RAM protection (`syncFullHistory: false`, silent logger, configurable active socket cap with graceful LRU standby for `personal_crm` lines) to run safely on the 1 GB AWS Lightsail host.

### Non-Goals
- Bulk marketing blasts, cold-outreach broadcast lists, or mass spam campaigns (intentionally omitted to prevent WhatsApp account bans).
- Syncing WhatsApp group chats, Channels/Newsletters, Status updates, or WhatsApp voice/video calls (SWK OS already provides LiveKit & Cloud PBX for calling).
- Full historical chat/media archive downloads on link (`syncFullHistory: false`).
- Media attachment downloading/re-hosting in v1 (non-text messages log clean placeholders like `[Image]`, `[Document: filename.pdf]`, `[Voice note]`, `[Location]` plus any caption text).

### Anti-Goals (Failure Conditions)
- Exposing any personal/family chat (`crm_synced = 0` on a `personal_crm` line) to the Owner, Manager, Admin, or another staff member via any API, inbox, search, or `/api/e/whatsapp_messages` export — even if the line is later switched to `company_full`.
- Exposing Owner Shabib’s or Independent Rex’s sessions, client chats, or confidential Owner briefings to Manager Haseeb or other non-authorized roles (`tests/role-visibility.ts`).
- Leaking a Vault Lead’s unmasked phone number or client name to a non-custodian, or leaking Owner’s private VIP chats into an agent’s Leads Vault thread.
- Silently sending staff/Vault/automated client messages out of Owner Shabib’s personal phone or another employee’s SIM.
- Running live Baileys sockets inside the isolated Demo workspace (`inDemo()`).
- Crashing the 1 GB Lightsail container (`NODE_HEAP_MB=400`) from unbounded socket/cache memory growth.
- Sending duplicate Morning or Night briefs on container restarts inside the schedule window.
- Creating junk CRM leads from personal contacts texting a staff member’s Personal SIM.

---

## 3. Constraints

- **Runtime & Stack:** Node `>= 22`, ESM (`"type": "module"`), Fastify 5, React 19, TypeScript, esbuild (`--format=esm --packages=external`), existing `qrcode@^1.5.4` package.
- **Dual Database Support:** Every schema migration and SQL query must work cleanly on both local SQLite (`better-sqlite3`) and production Supabase PostgreSQL (`PgDatabase` + `toPg()` in `src/server/db.ts` + `ddl()` in `src/server/schema.ts`).
- **Host Footprint:** Production runs via `deploy/free/docker-compose.yml` on AWS Lightsail (1 GB RAM VM, `NODE_HEAP_MB=400` default) behind Cloudflare Tunnel (`https://os.swk.properties`).
- **Access & Confidentiality:** `src/server/staff-access.ts` must never be imported from `src/web` or `src/shared` (`tests/client-leak.ts`). Encrypted key columns must end in `_enc` so `src/server/integrations/supabase.ts` defense-in-depth denylist never mirrors them.

---

## 4. Approaches Considered

| Approach | Summary | Trade-offs | Decision |
|---|---|---|---|
| **1. Embedded Baileys v7 inside SWK OS + Encrypted DB Auth Store** | Run official `baileys@^7.3.1` directly inside the `swkos` Node 22 process, storing Signal credentials AES-256-GCM encrypted in SWK OS’s database with configurable RAM guards (socket cap with LRU standby + optional idle-sleep for Personal SIMs). | Shares `swkos` RAM (bump `NODE_HEAP_MB` to `512–600` if >6 lines stay active 24/7, or enable idle-sleep for Personal SIMs); ~3–5s reconnect on container deploy. Zero extra containers, ports, or backup complexity. | **Selected** |
| **2. Separate Baileys Docker Sidecar (`swkos-wa`)** | Run a dedicated Node container in `deploy/free/docker-compose.yml` communicating with `swkos` over internal HMAC HTTP webhooks. | Isolates WhatsApp memory/restarts from OS deploys, but adds ~60–80 MB baseline RAM for a second Node runtime on a 1 GB VM, extra container ops, and split auth persistence. | Rejected |
| **3. Owner/Company Always-On + On-Demand Staff Only** | Keep only 1–2 Owner/Company lines connected 24/7 and disconnect all staff lines after 20 min idle. | Lowest RAM (~60 MB total), but Personal SIM CRM messages don’t sync while SWK OS is closed. Incorporated as an **optional Admin toggle** (`wa_baileys_sleep_idle_personal`) inside Approach 1. | Folded into Approach 1 |

---

## 5. System Design

### 5.1 Database Schema & Migrations

Add migration **`038_whatsapp_baileys_sessions`** to `MIGRATIONS` in `src/server/schema.ts`:

```sql
CREATE TABLE IF NOT EXISTS wa_baileys_sessions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  slot_key TEXT NOT NULL UNIQUE,          -- 'user:<user_id>' or 'company'
  owner_user_id INTEGER,                  -- NULL for dedicated shared 'company' slot
  label TEXT NOT NULL DEFAULT '',
  phone_digits TEXT NOT NULL DEFAULT '',  -- E.164 digits without '+', populated on connect
  jid TEXT NOT NULL DEFAULT '',           -- Primary WhatsApp JID (e.g. 9715...@s.whatsapp.net)
  lid TEXT NOT NULL DEFAULT '',           -- Linked LID if provided by WhatsApp v7
  privacy_mode TEXT NOT NULL DEFAULT 'personal_crm', -- 'personal_crm' | 'company_full'
  mode_locked INTEGER NOT NULL DEFAULT 0, -- 1 = only Owner/Admin may change privacy_mode
  is_company_default INTEGER NOT NULL DEFAULT 0,
  is_brief_sender INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'disconnected', -- disconnected|connecting|qr|connected|sleeping|logged_out|error
  last_error TEXT,
  last_connected_at TEXT,
  last_active_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS ix_wa_baileys_owner ON wa_baileys_sessions(owner_user_id);

CREATE TABLE IF NOT EXISTS wa_baileys_auth_keys (
  session_id INTEGER NOT NULL,
  key_type TEXT NOT NULL,                 -- 'creds' or Signal key category (e.g. 'pre-key', 'session', 'lid-mapping')
  key_id TEXT NOT NULL,                   -- 'main' for creds, else Baileys key id
  value_enc TEXT NOT NULL,                -- AES-256-GCM encrypted BufferJSON string
  updated_at TEXT NOT NULL,
  PRIMARY KEY (session_id, key_type, key_id)
);
```

Extend the `whatsapp_messages` entity in `src/shared/entities/automation.ts` (automatically migrated for both SQLite and PostgreSQL by `syncSchema()`):
- `session_id`: `I('session_id', 'Linked line', { hidden: true })` — `NULL` for Meta Cloud API, integer ID of `wa_baileys_sessions.id` for Baileys.
- `owner_user_id`: `I('owner_user_id', 'Line owner', { hidden: true })` — `owner_user_id` of the linked session (`NULL` for Cloud API or shared `company` slot).
- `crm_synced`: `B('crm_synced', 'CRM synced', { default: true, hidden: true })` — `1` if Cloud API, `company_full` at ingestion, or matched to a CRM Lead/Contact/Party (or manually synced by user); `0` for non-CRM personal chats on a `personal_crm` line.
- `transport`: `T('transport', 'Transport', { hidden: true })` — `'cloud_api'` or `'baileys'`.

> **Backwards-compatibility:** Existing rows in `whatsapp_messages` have `session_id IS NULL`. All queries treat `session_id IS NULL` as `crm_synced = 1` (Cloud API company inbox).

### 5.2 Settings (`src/server/settings.ts` & `src/server/integrations/catalog.ts`)

Add defaults to `SETTING_DEFAULTS` in `src/server/settings.ts`:
- `wa_baileys_enabled: true` — master switch allowing QR Linked Devices in production (always disabled in Demo workspace).
- `wa_baileys_max_active: 8` — hard cap on concurrent live Baileys sockets (range `1..20`).
- `wa_baileys_sleep_idle_personal: false` — optional 1 GB VM memory saver: cleanly disconnects idle `personal_crm` sockets after 20 min of no UI/send activity and auto-reconnects when the user opens WhatsApp or sends a message.
- `wa_baileys_allow_automations: true` — allows `overdueReminders`, `notifyMilestone`, and follow-up drafts to send over the **dedicated Company Baileys SIM** (`slot_key = 'company'` or `is_company_default = 1` with `owner_user_id IS NULL`) when Cloud API is not configured (User Decision; never uses personal or individual staff SIMs).
- `wa_brief_morning_enabled: true`
- `wa_brief_morning_time: '08:30'` (Dubai time `HH:MM`)
- `wa_brief_night_enabled: true`
- `wa_brief_night_time: '20:30'` (Dubai time `HH:MM`)
- `wa_brief_send_to_owner_self: true` — when Owner’s own WhatsApp is linked, automatically deliver Morning Brief, Night Brief, 10:30 Attendance Report, and `messageOwners()` alerts directly to Owner’s *"Message Yourself"* chat in addition to any numbers in `wa_owner_numbers`.
- `wa_brief_include_1030_attendance: true` — keeps the existing 10:30 AM attendance check alert configurable alongside the two complete briefs.

*(Keep legacy `wa_owner_daily_report` key in `SETTING_DEFAULTS` for schema backwards-compatibility, superseded in scheduler and UI by the unified Morning & Night Complete Brief settings.)*

### 5.3 Baileys Session Manager (`src/server/integrations/whatsapp-baileys.ts`)

#### Encrypted DB Auth State (`useEncryptedDbAuthState(sessionId)`)
- Reads/writes `creds` (`key_type='creds', key_id='main'`) and Signal keys (`key_type`, `key_id`) in `wa_baileys_auth_keys`.
- Uses `BufferJSON.replacer` / `BufferJSON.reviver` from `baileys`, wrapped in `encryptSecret(...)` on write and `decryptSecret(...)` on read.
- Wraps `state.keys` with Baileys’ `makeCacheableSignalKeyStore(keys, silentLogger)` to minimize DB queries per message while persisting writes immediately.
- On `unlink` or `DisconnectReason.loggedOut` (401), deletes all rows in `wa_baileys_auth_keys` for `session_id` and sets `status = 'logged_out'`.

#### Socket Lifecycle, RAM Protection & Cap Eviction (Builder Call)
- **Demo Guard:** If `inDemo()` is true, all connect/boot/send operations return `{ ok: false, error: 'WhatsApp Linked Devices are disabled in the demo workspace.' }` and never open sockets.
- **Socket Options:**
  - `version`: cached latest WA Web version via `fetchLatestBaileysVersion()` with safe fallback.
  - `logger`: silent pino-compatible stub (zero credentials or messages written to stdout/logs).
  - `syncFullHistory: false`
  - `markOnlineOnConnect: false` (keeps phone notifications working normally)
  - `generateHighQualityLinkPreview: false`
  - `browser: ['SWK OS', 'Chrome', '1.0.0']`
  - `printQRInTerminal: false`
- **QR & Pairing Code Flow:**
  - When `connectSession(sessionId, { pairingPhone? })` runs without saved `creds.registered`:
    - **QR mode:** on each `connection.update` carrying `qr`, generate a PNG Data URL via `QRCode.toDataURL(qr, { width: 280, margin: 2 })` stored in memory for that `sessionId` with `qrExpiresAt = Date.now() + 55_000`. If not scanned within 2 minutes total, close the pending socket and set `status = 'disconnected'`.
    - **Pairing Code mode:** when `pairingPhone` (normalized E.164 digits, no `+`) is passed, call `sock.requestPairingCode(pairingPhone)` once initialized and store the 8-character code in memory (`pairingCode`, expires in 2 min) for display in the UI.
- **Auto-Boot, Priority & Runtime LRU Standby (Builder Call):**
  - Called asynchronously after `app.listen(...)` in `src/server/index.ts`.
  - Queries saved `wa_baileys_sessions` (`creds` present, `status NOT IN ('logged_out', 'disconnected')`), ordered by priority: `is_brief_sender DESC, is_company_default DESC, (slot_key = 'company') DESC, (privacy_mode = 'company_full') DESC, id ASC`.
  - Starts sockets up to `wa_baileys_max_active` (if `wa_baileys_sleep_idle_personal` is enabled, `personal_crm` lines stay `'sleeping'` until opened/used).
  - **At runtime when the cap (`wa_baileys_max_active`) is reached:** instead of failing a 9th staff member’s connect request, automatically put the least-recently-active lower-priority `personal_crm` socket into `'sleeping'` state (`sock.end()`, encrypted DB keys preserved). Pinned sessions (Owner’s session, `is_brief_sender`, `is_company_default`, `'company'`, `company_full`) are never auto-evicted. If ALL slots are occupied by pinned sessions, return HTTP `429` instructing Admin to raise `wa_baileys_max_active`.
  - Sleeping sessions show a `Standby — auto-resumes on open` pill and automatically reconnect (~3s) when the user opens their inbox or sends a message.
- **Reconnect Backoff & Graceful Shutdown:**
  - Transient closes retry with exponential backoff (`3s, 6s, 15s, 30s, 60s`, max 5 consecutive failures → `status = 'error'`).
  - `shutdownBaileysSessions()` hooked into `SIGTERM`/`SIGINT` in `src/server/index.ts`: calls `sock.end(undefined)` without logging out devices.
- **Anti-Ban Outbound Throttle:**
  - In-memory token bucket per `sessionId`: max **20 outbound messages per minute** (burst 5). Automated client messages (`overdueReminders`, `notifyMilestone`) over a dedicated Company SIM are paced with a 1.5s gap between recipients.
- **Testable Factory Seam:**
  - Export `setBaileysFactoryForTest(...)` so automated tests exercise pairing, inbound sync, privacy isolation, Vault masking, self-chat bot, and outbound briefings without live WhatsApp network traffic.

#### Inbound Message Processing (`handleBaileysUpsert`)
For each message in `messages.upsert` (`type === 'notify'`):
1. **Filter non-1:1 traffic:** Ignore `@g.us` (groups), `@broadcast` / `status@broadcast` (statuses/broadcasts), `@newsletter` (channels), or empty/protocol-only messages (`protocolMessage`, `senderKeyDistributionMessage`, `reactionMessage`).
2. **Extract peer phone digits safely (Baileys v7 LID-aware):**
   - Resolve phone digits from `msg.key.remoteJid` (`@s.whatsapp.net`) or `msg.key.remoteJidAlt` / `sock.signalRepository.lidMapping` (`@lid`), normalized via `normalizePhone(...)`. Skip if unresolvable.
3. **Deduplication:** Skip if `whatsapp_messages` already has `wa_message_id = msg.key.id` for this `session_id` (prevents duplicates on reconnects or our own outbound echoes).
4. **Extract readable text body:**
   - Support `conversation`, `extendedTextMessage.text`, `imageMessage` (`[Image]` + caption), `videoMessage` (`[Video]` + caption), `documentMessage` (`[Document: fileName]` + caption), `audioMessage` (`[Voice note]`), `locationMessage` (`[Location]`), `contactMessage` (`[Contact]`), `buttonsResponseMessage`, `listResponseMessage`.
5. **Direction & Owner Self-Chat Commands:**
   - `isSelfChat = (peerDigits === session.phone_digits)`.
   - `direction = msg.key.fromMe ? 'out' : 'in'`.
   - If `isSelfChat` and `msg.key.fromMe`: trigger **Owner Self-Chat Staff Bot** ONLY when the session belongs to Owner/Admin, `wa_staff_bot` is enabled, the message ID is not in our recent bot-echo set, AND the message matches an explicit command (`help`, `report`, `morning`, `night`, `brief`, `overdue`, `leads`, `deal <ref>`, `task <text>`, or starts with `jarvis ` or `? `). Store bot exchanges with `origin = 'staff'` / `'staff command'` (confidential Owner/Admin-only).
6. **Leads Vault Zero-Leak Intercept (Company Lines Only — Builder Call):**
   - Run `lookupVaultMatchByPhone(peerDigits)` ONLY when `session.slot_key === 'company'` OR `session.privacy_mode === 'company_full'` (NEVER on `personal_crm` lines and NEVER on Owner’s personal line or `isSelfChat`).
   - If matched on a company line:
     - Store with `wa_id = 'vault:' + vaultMatch.vault_ref`, `contact_name = 'Vault Lead ' + vaultMatch.vault_ref`, `crm_synced = 1`, `party_id = null`, `lead_id = null`, `origin = 'vault:' + vaultMatch.vault_ref`, `session_id`, `owner_user_id`, `transport = 'baileys'`.
     - Notify assigned custodian via `notify(...)` with `scrubLeadSecretsFromText(...)` (only for inbound `!msg.key.fromMe`).
     - Stop processing.
   - Update `stampExistingCommsForVaultLead()` in `src/server/domain/lead-vault.ts` to skip rows belonging to `personal_crm` sessions (only stamping Cloud API and `company` / `company_full` rows), ensuring Owner’s or unassigned staff’s private chats are never pulled into an agent’s Leads Vault history.
7. **Privacy Mode & CRM Matching (Ingestion-Time Immutable — Builder Call):**
   - Check `knownParty = findPartyByPhone(peerDigits)` and `knownLead = leadByPhone(peerDigits)`.
   - Determine `crmSynced` at ingestion time:
     - If `session.slot_key === 'company'` or `session.privacy_mode === 'company_full'`: `crmSynced = 1`.
     - If `session.privacy_mode === 'personal_crm'`: `crmSynced = (knownParty || knownLead) ? 1 : 0`. (If the peer is an `unmasked` Vault Lead assigned to `session.owner_user_id`, treat as `crmSynced = 1`; if it is a masked or unassigned Vault Lead, treat as `crmSynced = 0` so no Vault metadata leaks.)
   - **Immutability:** `crm_synced` stamped at ingestion is NOT retroactively flipped to `1` if Owner/Admin later changes that line’s `privacy_mode` to `company_full` — past personal chats remain permanently private to the line owner. Changing mode applies only to future messages and sends an in-app notification to the staff member.
   - **Manual Opt-In for Late Leads:** Staff have an explicit **"Sync this chat to CRM"** button on any `personal_crm` thread whose contact was later added as a Lead/Party, which explicitly marks that thread’s rows `crm_synced = 1`.
   - Insert into `whatsapp_messages` with `session_id`, `owner_user_id`, `crm_synced`, `transport: 'baileys'`, `party_id`, `lead_id`, `contact_name`.
   - **Auto-lead creation (`wa_auto_leads`) & Customer Bot (`wa_customer_bot`):** Execute ONLY on `slot_key === 'company'` or `company_full` sessions (and Cloud API), NEVER on `personal_crm` sessions and NEVER on `fromMe` messages.
   - **Staff Bot on Company Line:** If (`slot_key === 'company'` or `company_full`) and `!msg.key.fromMe` and `ownerNumbers().includes(peerDigits)` and `wa_staff_bot` is enabled, handle staff commands (`help`, `report`, `morning`, `night`, `overdue`, `leads`, `deal ...`, `task ...`, Jarvis) and reply via that session.

### 5.4 Unified Outbound Routing (`src/server/integrations/whatsapp.ts`)

Add explicit transport scopes to `sendWhatsApp(toRaw, text, opts)` so outbound messages NEVER accidentally impersonate Owner or leak across SIMs:

- **`opts.sessionId` (explicit session):** Sends strictly through that Baileys session (waking from `'sleeping'` if needed). Route layer verifies caller authorization before passing `sessionId`.
- **`opts.transportScope = 'company_only'` (Blind Vault sends `vault:VL-xxxx`, `overdueReminders`, `notifyMilestone`, follow-up `sendDraft`):**
  1. If Meta Cloud API is configured (`waConfigured()`): use Cloud API.
  2. Else if `wa_baileys_allow_automations` (or blind Vault send) and a **dedicated Company Baileys SIM** is connected (`slot_key = 'company'`, or `is_company_default = 1` with `owner_user_id IS NULL`): use that dedicated Company Baileys SIM.
  3. **NEVER** falls back to Owner Shabib’s personal session or an individual employee’s SIM. If neither Cloud API nor a dedicated Company SIM is connected, fail with a clear error (`"Connect a dedicated Company WhatsApp SIM or Meta Cloud API to send blind Vault or automated client messages."`).
- **`opts.transportScope = 'owner_briefing'` (Morning Brief, Night Brief, 10:30 Attendance, `messageOwners()`):**
  1. Connected `is_brief_sender = 1` Baileys session ->
  2. Connected dedicated `'company'` / `is_company_default = 1` Baileys session ->
  3. Owner’s own connected Baileys session ->
  4. Meta Cloud API.
- **Default (`scope=company` interactive CRM send with no `sessionId`):**
  1. Meta Cloud API (`waConfigured()`) ->
  2. Connected dedicated `'company'` / `is_company_default = 1` Baileys session ->
  3. Fail cleanly (never silently hijack Owner’s or another staff member’s personal SIM).
- **Status helpers:**
  - `waConfigured()` stays strictly **Meta Cloud API only** (no silent behavioral changes to existing Cloud-API checks).
  - `waCompanyRelayConfigured()` = `waConfigured()` OR connected dedicated Company Baileys SIM (`slot_key = 'company'` or `is_company_default = 1` with `owner_user_id IS NULL`). Used by `overdueReminders()`, `notifyMilestone()`, and `crm-vault.ts` (`whatsapp_relay_configured`) so automated reminders and blind Vault relay seamlessly work on a dedicated Company Baileys SIM (User Decision).
  - `waAnyConfigured(userId?)` = `waCompanyRelayConfigured()` OR caller has a linked Baileys session (used for inbox/UI status badges).

### 5.5 Strict Privacy, Confidentiality & RBAC Rules

| Actor | Link & send on own WhatsApp (`scope=mine`) | View other staff's `personal_crm` non-CRM (`crm_synced=0`) | View `scope=company` CRM & shared `'company'` slot | View & reply on staff `company_full` SIMs (`scope=session:<id>`) | View Owner briefings & staff-bot rows | Manage `mode_locked`, Company SIM slot & Briefings |
|---|---|---|---|---|---|---|
| **Owner (`shabib@swk.properties`)** | Yes | **NEVER** | Yes (all CRM + Cloud API + `'company'`) | **Yes — View & Send Replies** *(User Decision)* | Yes | Yes |
| **Admin (`admin@swk.properties`)** | Yes | **NEVER** | Yes (all CRM + Cloud API + `'company'`) | **Yes — View & Send Replies** *(User Decision)* | Yes | Yes |
| **Manager (`haseeb@swk.properties`)** | Yes | **NEVER** | Managed staff + `'company'` only (**excludes Owner & Rex** per `deal-scope.ts`) | **View-only** on managed staff’s `company_full` SIMs (**excludes Owner & Rex**); can reply on shared `'company'` slot | **NEVER** | No |
| **Independent (`rex@swk.properties`)** | Yes | **NEVER** | Own leads/parties only (per `deal-scope.ts`) | **No** | **NEVER** | No |
| **Office Admin / HR / Restricted Staff** | Yes *(no `crm:edit` required for `scope=mine`)* | **NEVER** | Assigned Vault Leads only (unless `crm:view` grants scoped records) | **No** | **NEVER** | No |
| **Client Portal (`party_id != null`)** | **No** | **NEVER** | **No** | **No** | **NEVER** | **No** |

**Defense-in-Depth Enforcement:**
1. **Confidential Briefings & Staff Bot Origin Filter (Builder Call):** Any `whatsapp_messages` row with `origin IN ('morning_briefing', 'night_briefing', 'attendance_1030', 'daily report', 'staff', 'staff command')` is strictly restricted to **Owner & Admin** across ALL endpoints (`/api/whatsapp/*`, `/api/inside/whatsapp/*`, and `/api/e/whatsapp_messages`).
2. **SQL-Level Isolation (`deal-scope.ts` + `engine.ts` + `integrations.ts` + `inside-app.ts`):**
   - Every query for non-own sessions unconditionally filters `COALESCE(crm_synced, 1) = 1` (preventing exposure of any `personal_crm` non-CRM messages, even after a mode change).
   - `deal-scope.ts` (`whatsapp_messages`) preserves the deployment-blocking Manager Haseeb ↔ Owner Shabib / Independent Rex isolation verified by `tests/role-visibility.ts`.
   - `/api/e/whatsapp_messages` CRUD & CSV export apply the exact same SQL WHERE filter (`(owner_user_id = ? OR COALESCE(crm_synced, 1) = 1)` + confidential origin gate + `deal-scope.ts` + Vault masking) so pagination, search counts, and exports never leak private chats or Owner briefings.
3. **Outbound Send Rules:**
   - On `scope=mine`, any non-client staff member may send to any non-Vault number (or an `unmasked` Vault Lead explicitly assigned to them) without needing `crm:edit`. UAE DNC (`assertMayContact()`) still blocks sends to opted-out CRM/Vault numbers.
   - On `scope=session:<id>` for a staff member’s `company_full` SIM: Owner and Admin may both view and send replies (recorded with `origin = '<Actor Name> (via <Line Label>)'` and logged in `audit_log`); Manager Haseeb is strictly view-only (composer hidden & server rejects with `403`).
   - On blind Vault tokens (`vault:VL-xxxx`), sending always uses `transportScope: 'company_only'` (Cloud API or dedicated `'company'` SIM) so the masked phone number never touches an agent’s personal phone.
4. **Owner RBAC Matrix (`src/shared/rbac-matrix.ts`):**
   - Keep `crm.whatsapp` controlling Company CRM WhatsApp access (`/api/whatsapp/threads?scope=company`, etc.) while `/api/whatsapp/baileys/*` and `scope=mine` stay available to all staff whenever `wa_baileys_enabled = true`.
5. **Restricted Staff Route Access:**
   - Add `/whatsapp` to `exactAllowed` in `src/shared/access.ts` (`isAllowedPathForRestrictedStaff`), and allow `WhatsAppPage.tsx` to render **My WhatsApp** (plus assigned Vault Leads) without requiring `crm:view`.
6. **Multi-Line Thread Grouping & `mobile-inside` Backwards Compatibility (Builder Call):**
   - In `scope=company`, merge messages by `wa_id` into one unified client timeline with per-bubble line badges (`Company Line`, `Cloud API`, `Fareed · CRM sync`), and replies send via `company_only` / Company default line.
   - In `scope=mine` and `scope=session:<id>`, filter strictly by `session_id` (`GROUP BY wa_id` within that single line).
   - When existing shipped native `mobile-inside` APKs call `/api/inside/whatsapp/threads`, `/thread/:waId`, or `/send` **without a `scope` parameter**, preserve exact existing behavior (assigned Vault Leads + Company CRM threads for `crm:view` users). New web/app views explicitly pass `scope=mine | company | session:<id>`.

### 5.6 2x Daily Complete Company Briefings (`src/server/integrations/owner-briefings.ts`)

Create a dedicated, testable module `src/server/integrations/owner-briefings.ts` compiling both complete daily briefs in Dubai time (`Asia/Dubai`):

#### 1. Morning Complete Company Brief (`buildOwnerMorningBrief(day?)`, default `08:30` Dubai)
Formatted cleanly for WhatsApp readability (~1,200–2,200 chars):
1. **Header:** `*SWK PROPERTIES — COMPLETE MORNING BRIEF (${today})*` + greeting to Owner Shabib Siraj.
2. **Pipelines & Inventory:** Active deals by division (`Off-Plan`, `Secondary`, `Leasing`), total open jobs + opened this month, active available units/listings count.
3. **Leads & Enquiries:** Total `New` / unassigned leads, open enquiries waiting for response (highlighting any waiting >1 hour).
4. **Today’s Schedule:** Viewings scheduled today (count + up to 5 brief lines with time/client/property), tasks due today & overdue tasks count.
5. **Finance & Cash (AED):** Bank/cash balance, month-to-date revenue, unbilled revenue, open receivables (AR) + overdue AR (amount & invoice count), open payables (AP) + bills due within 7 days.
6. **Compliance & Expiries (next 30 days):** Expiring leases, expiring documents/attachments/NOCs, open Trakheesi permit alerts, open support tickets.
7. **Awaiting Owner Decision:** Exact breakdown from `ownerDecisionCounts()` (master log changes, seal/signature requests, delete requests, manager admin decisions, deal withdrawals).

#### 2. Night Complete Company Brief (`buildOwnerNightBrief(day?)`, default `20:30` Dubai)
1. **Header:** `*SWK PROPERTIES — COMPLETE NIGHT BRIEF (${today})*` + end-of-day wrap.
2. **Today’s Attendance:** Reuses active employee + `isExemptFromOperationalTracking` logic (Owner, Admin, Rex exempt): On-time (<=10:05), Field GPS check-ins, Late (>10:05, with names), Absent/unaccounted (with names), On Leave.
3. **Daily Staff Work Reports (`daily_reports`):** Count submitted (`status IN ('Submitted (Frozen)','Approved by Manager')`) vs. missing active staff (lists missing names) + aggregated activity counts logged today (`sys_calls_count`, `sys_leads_contacted`, `sys_viewings_completed`, `sys_tasks_completed`, `sys_offers_logged`).
4. **Today’s Sales, Leads & Deals Activity:** New leads captured today (`dubai_day(created_at) = today`), enquiries received today vs answered vs still waiting, viewings completed today vs cancelled/no-show, deals/jobs created or updated today, offers logged today.
5. **Today’s Finance Activity (AED):** Invoices posted today (count & AED total), receipts/money collected today (count & AED total), supplier payments posted today (AED), and closing overdue AR balance.
6. **Still Awaiting Owner Decision Tonight:** Remaining `ownerDecisionCounts()` total & breakdown.
7. **Tomorrow’s Preview:** Viewings scheduled tomorrow + tasks due tomorrow.

#### Shared Owner Delivery & Scheduler Wiring (Builder Call)
- Extract **`deliverToOwners(text, { origin, tpl, name })`**:
  1. Collects all unique E.164 digits from `wa_owner_numbers`.
  2. If `wa_brief_send_to_owner_self` is enabled and Owner (`shabib@swk.properties`) has a connected Baileys session with `phone_digits`, adds Owner’s `phone_digits` (so sending from Owner’s own linked session delivers straight into Owner’s *"Message Yourself"* chat).
  3. Sends each recipient via `sendWhatsApp(..., { transportScope: 'owner_briefing', origin, tpl })` (splitting cleanly only if >3,800 chars).
  4. Reused by **Morning Complete Brief**, **Night Complete Brief**, **10:30 AM Attendance Report** (`sendOwner1030AttendanceReport()`), and **`messageOwners()`** (AI agent reports & urgent alerts) so zero Owner reports silently drop when only Owner’s phone is linked.
- In `src/server/scheduler.ts`:
  - **Morning Complete Brief:** `oncePerDayPersistent('wa-complete-morning', day)` when `wa_brief_morning_enabled` is true and `hhmm >= morningTime && hhmm < '12:00'`.
  - **Night Complete Brief:** `oncePerDayPersistent('wa-complete-night', day)` when `wa_brief_night_enabled` is true and `hhmm >= nightTime && hhmm <= '23:55'`.
  - **10:30 AM Attendance Report:** `oncePerDayPersistent('swk-att-1030', day)` gated by `!officeClosed && wa_brief_include_1030_attendance`.
  - Legacy `07:30` `wa-report` + `08:30` `swk-morning-brief` are consolidated into the single Morning Complete Brief; `sendOwnerMorningBriefing()` in `src/server/routes/swk-ops.ts` delegates to `sendOwnerCompleteBrief('morning')`.
  - Owner can also text `morning` or `night` to the WhatsApp Staff Bot at any time for an instant on-demand brief.

### 5.7 API Endpoints (`src/server/routes/whatsapp-baileys.ts`)

Register in `src/server/app.ts`:

- `GET /api/whatsapp/baileys/status` — (any signed-in non-client staff):
  - Returns caller’s own `mySession`, live `qrDataUrl` & `qrExpiresAt`, `pairingCode`, `cloudApiConfigured`, `companyRelayConfigured`, and (for Owner/Admin) `allSessions[]` + `briefings` summary (and for Manager Haseeb: read-only list of managed staff’s `company_full` sessions + `'company'` slot, excluding Owner & Rex).
- `POST /api/whatsapp/baileys/connect` — (any signed-in non-client staff; rate-limited 10/min):
  - Body: `{ slot?: 'mine' | 'company', sessionId?: number, privacy_mode?: 'personal_crm' | 'company_full', label?: string, pairing_phone?: string }`.
  - Non-Owner/Admin may only connect `slot: 'mine'` and cannot override `privacy_mode` if `mode_locked = 1`.
- `POST /api/whatsapp/baileys/disconnect` — (session owner, or Owner/Admin):
  - Body: `{ sessionId: number, logout?: boolean }`.
- `PATCH /api/whatsapp/baileys/session/:id` — (session owner for `label` & unlocked `privacy_mode`; Owner/Admin for `mode_locked`, `is_company_default`, `is_brief_sender`, or changing any staff line’s `privacy_mode`). Notifies staff member and writes `audit_log` when Owner/Admin changes mode/lock.
- `POST /api/whatsapp/baileys/sync-thread` — (session owner of a `personal_crm` line):
  - Body: `{ waId: string }`. Explicitly opts in a specific thread on the caller’s own `personal_crm` line to `crm_synced = 1` once that contact exists in Leads/Parties.
- `GET /api/whatsapp/briefings/config` & `PUT /api/whatsapp/briefings/config` — (Owner/Admin): read/update morning & night Dubai times (`05:00..11:30` / `17:00..23:30`), toggles, self-chat toggle, `wa_owner_numbers`, `wa_baileys_allow_automations`, plus live Morning & Night text previews.
- `POST /api/whatsapp/briefings/send-now` — (Owner/Admin; rate-limited 6/min):
  - Body: `{ kind: 'morning' | 'night' }`. Sends immediately and returns `{ ok, sentTo, transport, errors, text }`.

### 5.8 User Interface (`WhatsAppLinkManager.tsx`, `WhatsAppPage.tsx`, `ExternalLinesPanels.tsx`)

Create shared `src/web/components/WhatsAppLinkManager.tsx` embedded in both `/whatsapp` (`WhatsAppPage.tsx`) and SWK Inside (`/inside` → `InsideWhatsAppPanel` in `ExternalLinesPanels.tsx`):

1. **Top Connection Bar & Scope Tabs:**
   - Shows caller’s own WhatsApp status pill (`Connected · +971 5X…`, `Standby`, `Not linked`) + **Connect My WhatsApp (QR)** button.
   - Scope switcher tabs above thread list:
     - **My WhatsApp** (always available to every staff member).
     - **Company & CRM** (visible when user has `crm:view` or assigned Vault Leads).
     - **Team Company SIMs** dropdown (Owner & Admin: inspect & reply on any `company_full` line; Manager Haseeb: view-only on managed staff’s `company_full` lines, excluding Owner & Rex).
   - On `personal_crm` non-CRM threads whose contact exists in CRM, show a subtle **"Sync to CRM"** button for opt-in sharing.
2. **Connect / Manage Drawer (Modal):**
   - **Tab 1 — Scan QR Code:** sharp QR image auto-polling every 2.5s while connecting + 3-step phone instructions (WhatsApp → Settings → Linked Devices → Link a Device).
   - **Tab 2 — Link with Phone Number:** enter `9715XXXXXXXX` → large copyable 8-digit pairing code for staff on mobile.
   - **SIM Privacy Selector:** Radio cards for *Personal SIM (Private + CRM Client Sync)* vs *Company SIM (Full Owner Visibility)*, displaying a lock badge when Owner/Admin locked the line.
   - **Controls:** Reconnect, Disconnect, Unlink Device (wipe encrypted keys).
3. **Owner Briefings & Team Lines Panel (Owner & Admin only):**
   - **2x Daily Complete Company Briefs Card:** Morning time (`08:30`), Night time (`20:30`), toggles (Morning, Night, 10:30 Attendance, *"Message Yourself"* self-delivery, Automated Client Reminders on Dedicated Company SIM), extra `wa_owner_numbers`, collapsible **Preview Morning / Night Brief**, and **Send Morning Brief Now** / **Send Night Brief Now** buttons.
   - **Linked Team & Company Lines Table:** Lists dedicated Company Desk slot, Owner, and every staff member’s linked line (phone, status, SIM mode, Lock toggle, Briefing Sender / Company Default toggles, Unlink, and 1-click **Open Inbox**). Includes **Link Dedicated Company SIM (QR)** button.

---

## 6. What’s Left to the Builder

- Exact pino-silent logger shim matching `baileys@^7.3.1` TypeScript definitions.
- Exact Tailwind/CSS classes matching SWK OS’s light/dark design tokens (`--bw-*`, `card`, `btn`, `badge`, `input`).
- Exact SQLite/PostgreSQL date expressions in `owner-briefings.ts` (reusing `dubai_day(...)`, `todayStr()`, `addDays()`).
- Minor UX polish (copy pairing code toast, QR countdown ring, mobile responsive drawer).

---

## 7. Verification Plan

Before claiming completion, run and verify:
1. `npm run typecheck` — zero TypeScript errors.
2. `npm run build` — both `build:web` and `build:api` succeed cleanly with `baileys@^7.3.1` externalized.
3. Dedicated automated test suite (`tests/whatsapp-baileys.ts`) with an injected mock Baileys socket verifying:
   - Encrypted auth key storage & reload (`wa_baileys_auth_keys` never stores plaintext JSON; excluded from `supabase.ts` schema).
   - `personal_crm` privacy isolation across `/api/whatsapp/*`, `/api/inside/whatsapp/*`, and `/api/e/whatsapp_messages` (non-CRM chats permanently private even after mode change; CRM-matched chats visible; unknown personal senders do NOT create junk leads; opt-in `sync-thread` works).
   - `company_full` Owner/Admin view **and reply** + `mode_locked` enforcement + Manager Haseeb view-only & Owner/Rex exclusion (`tests/role-visibility.ts` compliance).
   - Confidential Owner briefings & staff-bot rows hidden from Manager, Independent, Office Admin, HR, and Restricted Staff.
   - Leads Vault Zero-Leak (Vault interception applies only to Company lines/Cloud API; Owner's personal chats never leak to Vault; blind Vault sends use `company_only` transport; `unmasked` assigned leads can send from own line).
   - Automated reminders (`overdueReminders`, `notifyMilestone`) work on dedicated `'company'` Baileys SIM and NEVER fall back to personal/staff SIMs.
   - Morning & Night Complete Company Briefs, `deliverToOwners()` self-chat delivery, `oncePerDayPersistent` dedupe, and `send-now`.
   - Runtime LRU standby eviction at `wa_baileys_max_active` cap + demo workspace guard + anti-ban throttle + unscoped `mobile-inside` backwards compatibility.
4. Existing regression suites: `npm run test`, `npm run test:integrations`, `npm run test:superapp`, `tests/role-visibility.ts`, and `tests/client-leak.ts`.
