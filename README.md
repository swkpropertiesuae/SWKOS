# SWK Properties OS

<p align="center">
  <img src="public/brand/logo-png/swk-logo-gold-512.png" alt="SWK Properties LLC" width="180" />
</p>

**Complete UAE Real Estate Operating System (ERP, CRM, Portal Syndication & DLD Market Pulse)** built for **SWK Properties LLC (Dubai, UAE)** — live at **[https://os.swk.properties](https://os.swk.properties)**.

---

## 🏛️ 1. Company Hierarchy, Roles & Governance

| Role | Account holder | Sign-in email | Access |
| :--- | :--- | :--- | :--- |
| **Owner & Managing Director** | Shabib Siraj | `shabib@swk.properties` | Full control. Only the Owner can change the Owner account. Final approver for deletions and withdrawals. |
| **Admin** | SWK Admin | `admin@swk.properties` | Full access, under the Owner. The only account that can lock or change the office Wi-Fi (Settings, Attendance Wi-Fi). |
| **Operations Manager** | Mohammad Haseeb | `haseeb@swk.properties` | Broad operational access, employee records, the CRM Vault and the reception code screen. Deletions and administrative decisions need Owner approval. |
| **Independent** | Mohammed Islam (Rex) | `rex@swk.properties` | Works with SWK, sees only their own work. |
| **HR** | Rahaba Azeez | `rahaba@swk.properties` | Employee files, attendance, leave, payroll. |
| **Staff** | Talha Shabbir, Saifullah, Asif Khan | `@swk.properties` | Attendance and their own leads, deals and pipeline. Vault numbers stay hidden. |
| **Staff (swk.rent addresses)** | Fareed, Shahid | `@swk.rent` | Same as Staff. Their old `@swk.properties` address stays as an alias. |

Who sees which records: staff see only their own, the Manager sees the departments they manage, the Owner and Admin see everything (`src/server/domain/deal-scope.ts`). The roster lives in `src/server/staff-access.ts`; it is on the server only and never reaches a browser. Passwords and access rules are explained in [docs/ACCESS-AND-PASSWORDS.md](docs/ACCESS-AND-PASSWORDS.md).

---

## 🏢 2. Three Core Operational Departments & Step-by-Step UAE Workflow

The entire web OS (`/home` Launcher, `AppSidebar`, `/dashboard`, and `/swk/pipeline`) is organized into **3 Core Operational Departments** following the exact sequential UAE brokerage workflow:

1. **DEPT 01 — Sales of Off-Plan Projects (`OFFPLAN`)**
   - Developer Inventory & Launches → Promote & Campaign Syndication → Platform Leads Intake → Calls, Meetings & Follow-Ups → Site Visit & Show-Apartment Companion → EOI, Booking, SPA & Oqood (or Mandatory Non-Conversion Reason) → Legal UAE Payment / Escrow Collection → Handover & 50/50 Commission Split.
2. **DEPT 02 — Secondary Projects (`SECONDARY`)**
   - Seller / 3rd-Party A2A Inventory & Detailed Seller Requirements → Bayut, Dubizzle & Portal Promotion → Leads Intake → Qualification & Follow-Ups → Property Site Visits & Live Area Companion → Buyer Finance Status (`Cash`, `Mortgaged`, `Mortgage Pre-Approved`), **RERA Form F (MOU)**, Developer NOC & DLD Trustee Transfer (or Non-Conversion Reason) → Legal UAE Payment & Deal Withdrawal/Refund Protection → Title Deed Handover & 50/50 Commission Split (after 3rd-Party A2A share).
3. **DEPT 03 — Leasing Department (`LEASING`)**
   - Landlord Mandate or 3rd-Party A2A Partner Search (when direct inventory doesn't match client requirements) → **Bayut & Dubizzle** Live Portal Promotion → Tenant Leads Intake → Calls & Qualification → Property Viewings & Area Companion → Tenancy Contract, **Ejari Registration** & PDC Cheques → Legal Rent & Deposit Collection → Key Handover & 50/50 + A2A Commission Settlement.

---

## 🕒 3. Office Reception QR Attendance & Working Hours

- **Working hours (Dubai time):** Monday to Friday 10:00 AM to 7:00 PM, Saturday 10:00 AM to 4:00 PM, Sunday holiday. Check-in up to 10:05 AM is on time; later is late with the exact minutes.
- **How check-in works:** every check-in takes a live photo with a hand sign that changes each time. At the office: the accepted office Wi-Fi, then one tap or the reception QR. In the field: reason, building and live GPS, and it counts after the Manager, the Admin or the Owner approves it. One phone per person; a new phone needs approval once.
- **Office Wi-Fi:** the Owner and the Admin choose it on the Check-ins page or in the app: the Wi-Fi they are on, a second one, or one that staff tried after the building changed it. Until one is chosen nobody can check in at the office.
- **Reception code:** a fixed code (default) or a code that rotates every 20 seconds. The reception code screen is visible only to the Owner, Admin and Haseeb.
- **Times are stored in Dubai time.** A check-in at 10:11 shows as 10:11 AM.
- **Owner briefings:** a 09:30 AM morning briefing and a 10:30 AM attendance report go to the Owner by WhatsApp (when WhatsApp is connected).

Full detail: [docs/ATTENDANCE.md](docs/ATTENDANCE.md).

---

## 💳 4. Strictly Legal UAE Payment Modes, 50/50 Split & Deal Withdrawal Refunds

- **Zero Tolerance for Personal Accounts**: No client funds may ever be received in a Sales Advisor's personal bank account (`400 Bad Request` domain guard across `receipts`, `jobs`, and `transactions`).
- **Permitted Legal UAE Payment Channels**:
  - `SWK Company Bank Account (AED/FX)`
  - `Developer DLD Escrow Account`
  - `Manager's Cheque` / `Post-Dated Cheques (PDC)`
  - `Worldwide Currency Exchange (Licensed UAE Exchange House)`
  - `UAE-Permitted Crypto / USDT (VARA-Licensed Gateway)`
- **50–50% Net Commission Formula**:
  $$\text{Company Net Pool} = \text{Gross Commission (excl. VAT)} - \text{3rd-Party A2A Partner Share}$$
  $$\text{SWK Company Share (50\%)} = 0.50 \times \text{Company Net Pool}, \quad \text{Sales Advisor Share (50\%)} = 0.50 \times \text{Company Net Pool}$$
- **Deal Withdrawals & Client Refunds (`/swk/withdrawals` / `deal_withdrawals`)**:
  - Tracks developer/seller or client/buyer withdrawals post-booking or post-closing, computes the refundable amount vs. forfeiture/deduction based on payment stage and agreed SPA/Form F terms, routes through Manager review, and requires **Owner Shabib Siraj** approval before refund release.

---

## 🛡️ 5. Universal Audit Log, Mandatory Edit/Delete Reason & Pending Delete Bin (`Recycle Bin`)

- Every create, edit, delete request, status change, and approval is recorded in `audit_log`.
- **Mandatory Reason on Edit & Delete**: Any edit or delete requires a specific reason and immediately notifies **Owner (Shabib Siraj)**, **Manager (Mohammad Haseeb)**, and **IT/BDM (Talha Shabbir)**.
- **Pending Delete Bin (`/swk/recycle-bin` / `recycle_bin_requests`)**: When a non-Owner user deletes a record, it is held in the **Pending Delete Bin** (`Pending Owner Approval`) with a full snapshot and is **only permanently deleted after Owner Shabib Siraj approves**.

---

## 📈 6. Market Pulse, DLD Import, Site-Visit Area Guide & UAE Mortgage Calculator

- **24 Dubai Communities with Stock-Style Tickers (`/swk/market`)**: Covers Palm Jumeirah, Downtown Dubai, Dubai Marina, Business Bay, Dubai Hills Estate, Dubai Creek Harbour, JVC, JLT, Emaar Beachfront, MBR City / Sobha Hartland, DIFC, Arabian Ranches, DAMAC Hills & Lagoons, Dubai South & Expo City, Palm Jebel Ali, Al Furjan, City Walk, Bluewaters Island, Dubai Islands, Al Barari, Jumeirah Golf Estates, Arjan, Sheikh Zayed Road, and Motor City / Sports City.
- **DLD Import (`/dld-import`)**: real registered transactions come from the official Dubai Land Department open-data download (dubailand.gov.ae → Open Data → Transactions or Rents, or the Dubai Pulse datasets), as CSV or Excel. The importer recognises the DLD website and Dubai Pulse column names, asks you to pick any column it does not recognise, converts sq m to sq ft, maps DLD area names (e.g. *Marsa Dubai* → Dubai Marina) to Market Pulse areas, skips transactions already imported (same DLD number), explains every rejected row, and records each file as an import that the Owner, Admin or Manager can undo. Code: `src/server/domain/dld-import.ts`, `src/server/routes/dld.ts`, test `tests/dld-import.ts`.
- The old "daily DLD sync" inserted the same six sample transactions every morning; it no longer adds anything and hides those sample rows. Area prices, rents and yields on Market Pulse are SWK reference figures, and the page says so.
- **Area guide for site visits**: Provides Sales Advisors on a field visit with the community's stock-style price/sqft & yield ticker, nearby landmarks/metro/schools, ongoing projects, **15-year future outlook (2026–2041)**, and **top closing keywords & pitch phrases** tailored to the client.
- **UAE Mortgage Calculator**: Interactive calculator with Expat (80% LTV) / UAE National (85% LTV) / Off-Plan rules, DLD 4% fee + trustee/agency fee breakdown, and live UAE bank rates (FAB, Emirates NBD, ADCB, DIB, Mashreq, HSBC UAE).

---

## 👑 6a. Owner Home, Decisions, Sections & Custom Lists

- **Owner Home (`/owner`)** is where the Owner lands after signing in: what is waiting for their decision first (on phones too), then today's numbers (staff in, new leads, viewings, open deals, money collected, late tasks) and the main screens.
- **Decisions (`/decisions`)**: seal and signature requests, deal withdrawals at the Owner stage, delete requests, Manager decisions and company record changes in one list, oldest first, each with Approve / Reject (a reason is required to reject). The count is defined once in `src/server/domain/owner-approvals.ts` and is the same on Owner Home, the dashboard, the Owner workspace and the morning brief.
- **Back button** in the header on every screen: the previous screen, or one level up when a page was opened from a link.
- **Sections & menu (`/admin/sections`)**: the Owner or Admin can hide, rename or bring back any section or screen for the whole company, and add their own sections of shortcuts. Owner Home, Decisions and Settings cannot be hidden.
- **Custom lists (`/lists`)**: the Owner, Admin or Manager can create a new kind of list with their own columns (text, number, amount, date, yes/no, choice, phone, email, link), place it in any menu section, and share it with all staff or management only. Staff add, edit, delete their own rows and export to Excel/CSV. Branches (`/e/branches`) and document templates (`/e/doc_templates`) are added and deleted on their own screens.

---

## 🧭 6b. Home Board, Alarms, Portal Listings, Commissions, Warnings, Invoice Designer & Owner-only Customisation

- **Today's board (Home `/home` and Owner Home `/owner`)**: one sticky card per department (Off-Plan, Secondary, Leasing) listing every staff member with their **daily tasks** (due today + late), **tasks completed today** and **closings this month** (from Agent Commissions; AED value shown to management only). Staff are placed by their agent record's department; the Owner can move anyone with "Move". API: `GET /api/home/board`, `PUT /api/home/board/assign` (Owner).
- **Tasks · assigned from → to**: every open task shows who assigned it and to whom (`GET /api/home/tasks`). Staff see their own; management sees all.
- **Sticky notes, pop-up alerts & alarms**: notes for yourself; the Owner and management can also send a note to one person or to everyone. An *alert* pops up with a chime at its time (Dubai time); an *alarm* keeps ringing until it is marked done or snoozed (5 min / 15 min / 1 hour), with a browser notification when allowed. Repeat: once, daily, working days (Mon–Sat) or weekly. API: `/api/home/notes`. Code: `src/web/components/HomeBoard.tsx`, `src/web/components/AlarmCenter.tsx`, `src/server/routes/home-board.ts`.
- **Bayut & Property Finder listings (`/portal-listings`)**: every advert on Bayut, Property Finder and Dubizzle, grouped by agent (counts per portal, leads, views) or as a grid, with a link to the live advert. Records: `portal_listings` (add by hand or import the portal's CSV/Excel export from the table view). A live sync needs each portal's partner API credentials (Bayut Profolio / Property Finder Expert) — not connected yet.
- **Agent commissions (`/commissions`)**: earned vs paid vs still-to-pay per agent, every commission with its 50/50 split after the A2A share, and **payment records** (`commission_payments`, `CPY-YY#####`). Payments cannot exceed the agent share; paying it in full marks the commission Paid.
- **Warning register (`/warnings`)**: warnings issued by the Owner to staff (`employee_warnings`, `WRN-YY####`): level, reason, what happened, policy clause, what must change, consequence, review date, acknowledgement and the employee's response, with a printable warning letter. Only the Owner can issue, change or withdraw a warning; HR and management can read it.
- **Invoice designer (`/invoice-designer`)**: free-form UAE tax invoice with live preview — supplier and client TRN, date of supply, VAT per line (5 % / 0 % / exempt), VAT summary, AED equivalent for foreign currency, amount in words, our bank (IBAN with check-digit validation, SWIFT/BIC, IFSC for Indian accounts) and optionally the client's own account details; concerned person, company, phone and email. Saves to `custom_invoices` (`SWK-INV-YY#####`; totals recomputed on the server), prints or saves as PDF.
- **Owner-only customisation**: only the Owner can customise SWK OS. On every list and form the Owner sees **Customise screen** to rename any field, hide it from the form, choose the list columns, rename form sections, and **add new fields** (text, long text, number, amount, percent, date, date & time, drop-down, yes/no, phone, email, link) to an existing section or a new section, optionally as a list column. Everyone gets the Owner's layout. Sections & menus (`/admin/sections`), defining custom lists (`/lists`) and the UI theme are also Owner-only now. API: `/api/owner/entity-layouts`, `custom_fields` (Owner-only on the server).
- **Look**: sky blue pages, white cards, soft navy buttons ([DESIGN.md](DESIGN.md)). A company theme the Owner sets in Customise UI still takes priority.
- **Deal pipeline (`/pipeline`)**: the former brokerage dashboard. `/brokerage` and `/design/corbel` open it. Figures come from `GET /api/home/insights`, limited to the records each person may see.

---

## 🧑‍🤝‍🧑 6b-2. Teams, New Enquiries, Button Guide & Company Files (December 2026)

- **My team (`/my-team`)**: the Owner, Admin and HR create a team in one go: the leader and everybody under them. A leader opens a person and sees sign-ins, attendance, calls, follow-ups, daily work, tomorrow's plan and every change, and can report to the Owner with proof attached. Guide: [docs/TEAM.md](docs/TEAM.md).
- **New enquiries (`/enquiries`)**: website forms, live chat, portals, partners and clients in one list, with a pop-up at once and a reminder after one hour. Guide: [docs/WEBSITE-LEADS.md](docs/WEBSITE-LEADS.md).
- **Pop-up notices**: a new notice opens in the middle of the screen, on the web and in the app, at the same time.
- **Button guide**: turn it on under your name, then click any button to read what it does, when to use it and what can go wrong.
- **Business cards & company files (`/digital-card`)**: business card, profile picture, e-mail signature, property posts and logos in one company style, for everybody, on the web and in the app.
- **Bank statement check (Mortgage desk)**: upload a client's statement (PDF, scan, photo, Excel or CSV) and read the monthly figures and what the bank will ask about. The file is read and not kept.
- **Letters from HR (`/e/hr_letters`)**: staff ask for a letter, HR marks it ready, the person is told.
- **Fixed-rate end date** on a mortgage case: reminders 90 and 30 days before.
- **Hand over my work (`/work/handovers`)**: pass open work to a colleague before leave.

---

## 🖋️ 6c. 2026 Brand, Corporate Letterhead & View / Hide / Edit

- **Brand**: the 3D ribbon SWK logo, emblem, favicons and app icons from `SWK_Properties_Complete_Brand_Kit.zip` (Deep Navy Ink `#0A192F`, Royal Sapphire `#144272`, Architectural Cerulean `#2C74B3`, Frosted Glacier Sky `#72BFE8`; installer `tools/brand/install-brand-kit.py`, colours `tools/brand/recolor-palette.py`), in `public/brand/` and `public/brand/letterhead/`.
- **Letterhead on every document**: invoices, quotations, receipts, payment vouchers, statements, deal reports, payslips, purchase orders, all Document Studio templates, the Invoice designer, warning letters, Word (.docx) and PDF exports and dossiers follow `SWK_Properties_Corporate_Letterhead.docx`: top band, logo and company block, rule, emblem watermark, Headquarters / Direct contact / Regulatory footer (DED licence, RERA ORN) and bottom band. Server PDFs repeat the band and footer on every page with page numbers.
- **View / Hide / Edit before sending or downloading**: the print page of any record, Document Studio, Word Studio, the e-mail dialog and the brochure kit let you show or hide parts and edit text before the PDF is made or sent.

---

## 🎨 7. Brand — single source: swkpropertiesuae.com (superseded by the 2026 kit in section 6c: do not run `brand:sync` until the website has the new artwork, or it will bring back the old logo)

The logo, crest, social preview image and shared community/skyline photos come from the company website ([swkpropertiesuae.com](https://www.swkpropertiesuae.com), repo `swkpropertiesuae/swkpropertiesuae.com`, folder `public/brand/`). Committed copies live in `public/brand/web/`, `public/brand/site/og-default.jpg` and `public/media/communities/`. Code reads the logo paths from `src/web/lib/brand.ts` (`BRAND.icon`, `BRAND.iconHd`, `BRAND.logoLight`, `BRAND.logoDark`).

| File | Use on |
| :--- | :--- |
| `swk-logo-light.webp` | White or light surfaces (gold SWK, dark "PROPERTIES") |
| `swk-logo-dark.webp` | Petrol or dark surfaces (gold SWK, light gold "PROPERTIES") |
| `swk-icon.png`, `swk-icon-192.webp` | The SWK crest on its own |

```bash
npm run brand:sync                                                           # pull from the live website
BRAND_SOURCE=../swkpropertiesuae.com/public npm run brand:sync                # or from a local website checkout
```

After a sync, bump `BRAND_VERSION` in `src/web/lib/brand.ts` so browsers drop the old images. The browser tab icon (`public/favicon.ico`, `public/favicon/*`) was supplied by the owner and is deliberately not synced. Never edit synced files by hand: update the website, re-run the sync and commit.

---

## ⚖️ 7a. Legal, privacy and ownership

Start with [docs/legal/README.md](docs/legal/README.md): software licence, ownership, privacy notices, data protection register, UAE rules, third-party licences and what is still to be signed. Users read the software licence and the open-source notices in the system under **Legal** (`/legal`).

- **AI providers:** the Owner chooses which AI companies may receive data (Integrations → AI → Blocked AI providers). DeepSeek is blocked by default and is never treated as zero-retention, so personal details are always hidden before anything is sent to it.
- **E-invoicing:** record your accredited service provider under Integrations → E-invoicing. Owner Home warns from four months before the appointment deadline (30 Oct 2026 for revenue of AED 50m or more, 31 Mar 2027 otherwise) and shows the remaining steps. Readiness: `GET /api/einvoice/readiness`.
- **Marketing calls:** Vault calls work only in the hours of the setting `marketing_call_hours` (09:00-18:00), and never to a number marked *Opted out* or *Not Interested / DNC*. Code: `src/server/domain/telemarketing.ts`.
- SWK OS is proprietary software of SWK Properties LLC; see [LICENSE](LICENSE). The repository is private: do not copy or publish any part of it.

---

## ▶️ 8. Running, Verifying & Deploying

```bash
npm install
npm run dev                  # API on :8080 + Web on :5173
npm run typecheck            # TypeScript validation
npm run build                # Build Web (dist/web) + API (dist/server/index.mjs)
bash tests/run-all.sh        # All API suites, each on a fresh server (build first)
```

**Production** runs on AWS Lightsail (Stockholm) as a Docker Compose stack behind a Cloudflare Tunnel, with data in Supabase Postgres and nightly backups to Cloudflare R2. Updating the server is two commands, listed in [docs/OPERATIONS-RUNBOOK.md](docs/OPERATIONS-RUNBOOK.md). The older Cloudflare Containers deployment is retired ([docs/DEPLOY-CLOUDFLARE.md](docs/DEPLOY-CLOUDFLARE.md)).

---

## 📚 9. Documentation

| Topic | Document |
| :--- | :--- |
| Run and update the live server, backups, password reset, troubleshooting | [docs/OPERATIONS-RUNBOOK.md](docs/OPERATIONS-RUNBOOK.md) |
| Android and iOS apps: features, building, store submission | [docs/MOBILE-APP.md](docs/MOBILE-APP.md) |
| Production architecture and the AWS setup | [docs/DEPLOY-FREE.md](docs/DEPLOY-FREE.md), [docs/DEPLOY.md](docs/DEPLOY.md) |
| Accounts, roles, passwords, who sees what | [docs/ACCESS-AND-PASSWORDS.md](docs/ACCESS-AND-PASSWORDS.md) |
| Attendance, Wi-Fi lock, reception QR | [docs/ATTENDANCE.md](docs/ATTENDANCE.md) |
| CRM Vault and lead/document custody | [docs/HANDOVER-PROCESS.md](docs/HANDOVER-PROCESS.md) |
| Review requests after a won deal | [docs/REVIEW-REQUESTS.md](docs/REVIEW-REQUESTS.md) |
| Enquiries from the website, live chat, portals and partners | [docs/WEBSITE-LEADS.md](docs/WEBSITE-LEADS.md) |
| Teams, staff activity and reports to the Owner | [docs/TEAM.md](docs/TEAM.md) |
| Design rules for the web and the apps | [DESIGN.md](DESIGN.md) |
| Database (Supabase Postgres) | [docs/POSTGRES.md](docs/POSTGRES.md) |
| Dashboard and navigation | [docs/DASHBOARD.md](docs/DASHBOARD.md) |
| Security, dead-end and leak review of the web system and the apps (Dec 2026) | [docs/OS-REVIEW.md](docs/OS-REVIEW.md) |
| Owner review of workflow and ease of use (Nov 2026) | [docs/OWNER-REVIEW.md](docs/OWNER-REVIEW.md) |
| **Owner's Book (screen-by-screen manual, PDF, Nov 2026)** | [docs/owner-manual/SWK-OS-Owners-Book.pdf](docs/owner-manual/SWK-OS-Owners-Book.pdf) |
| Owner and Manager handbooks | [docs/OWNER_MASTER_HANDBOOK.md](docs/OWNER_MASTER_HANDBOOK.md), [docs/MANAGER_OPERATIONS_HANDBOOK_HASEEB.md](docs/MANAGER_OPERATIONS_HANDBOOK_HASEEB.md) |
