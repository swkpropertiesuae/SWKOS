# World-Class SWK Properties Off-Plan Showcase Engine (`/p/:slug`) & Standalone Export — Design Specification

**Date:** 2026-12-30  
**Status:** Ready for Owner Approval (Builder Check Completed)  
**Primary Repository:** `swkpropertiesuae/SWKOS`  
**Flagship Reference Launch:** KYOMI Residences by ANAX (`kyomi-by-anax`)  
**Visual / UX Benchmark:** `https://shahrukhz-danube.netlify.app/` (elevated to SWK Properties 2026–2027 Corporate Brand Identity + full downloadable sales collateral vault)

---

## 1. Intent & Why

SWK Properties advisors share off-plan launches primarily via **WhatsApp messages and broadcasts** directly to buyers on mobile phones. Today, the team faces a split gap:

1. Standalone mobile microsites like `shahrukhz-danube.netlify.app` convert exceptionally well on mobile because a buyer tapping a WhatsApp link lands in a focused, app-like `480px` single-column deal room (branded preloader, floating glass pill nav, interactive unit finder with price histogram, zoomable floor plans, saveable amenity favorites, dual video player, unit-linked payment calculator, dark EOI card, floating Enquire dock) — **but** they have **zero downloadable sales collateral** (no brochure PDF, no editable PowerPoint deck, no payment-plan PDF), require manual one-off Netlify builds, and bypass SWK OS contact governance.
2. SWK OS already powers `projects.swk.properties` (`tools/launch-pages/`) and `/p/:slug` (`PromoterShowcasePage.tsx`), with collateral generators (`catalog-kit.ts`) — **but** `projects.swk.properties` uses a heavy desktop agency-portal layout (multi-level navbar, full sitemap footer, cookie banner, 3 floating widgets), `/p/:slug` is gated to projects with `promoter_name` and only has rich data for Binghatti Arts District, **KYOMI Residences by ANAX** is not in SWK OS yet, and SWK OS does not generate the high-converting formatted WhatsApp broadcast message per project.

**Core Objective:** Build a single, repeatable, world-class **Off-Plan Showcase Engine** inside SWK OS so **every active off-plan project** automatically gets:
- A sleek, mobile-first SWK Properties deal-room link (`/p/:slug`, with `/p/os-:id` fallback and `?by=<Staff>` attribution).
- A **dedicated, ready-to-copy/send WhatsApp broadcast message** matching SWK's exact emoji card format.
- Full custom SWK-branded **Downloads Vault**: Brochure PDF, Editable PowerPoint Deck (`.pptx`), Payment Plan PDF, Launch Film (16:9 MP4), and Vertical Reel (9:16 MP4).
- **Flagship Launch #1: KYOMI Residences by ANAX (`kyomi-by-anax`)** seeded from official developer materials in Google Drive (`Kyomi brochure.pdf` & `KYOMI Floorplans.pdf`), complete with custom generated video, vertical reel, brochure PDF, PowerPoint deck, payment plan PDF, and a **self-contained standalone static export** (`exports/kyomi-by-anax/`) ready for instant browser preview or Netlify/Cloudflare drop.

---

## 2. Goals, Non-Goals & Anti-Goals

### Goals
1. **Universal Coverage Across All Off-Plan Projects:** Every active off-plan project in SWK OS (`is_off_plan = 1`, all 202+ seeded launches plus any newly added project) resolves live at `/p/:slug` (and `/p/os-:id`) without requiring manual per-project deployments or a mandatory `promoter_name`.
2. **Unified Mobile-First World-Class Deal Room UX:** Deliver the fast, tactile, zero-clutter card-app feel of `shahrukhz-danube.netlify.app` across **all** off-plan projects (including unifying `/p/the-arts-district-by-binghatti` while carrying over its DLD Market Proof, Golden Visa 2-Unit Bundle toggle, and 3D Tour as reusable optional cards), elevated with SWK Properties' official 2026–2027 Corporate Brand Identity (`#0E1925` Deep Architectural Navy, `#1273C5` SWK Cerulean, `#60C6F4` Luminous Sky, `#B5A180` Champagne Rule, `#F6F4EF` Warm Stone, `#FFFFFF` Pure Canvas White; `Cormorant Garamond` display serif, `Geist` / `Inter` UI sans, `JetBrains Mono` tabular numbers).
3. **Interactive Pricing on All 202+ Projects:** Use verified developer launch prices where published; for the ~132 seeded projects without a developer price list, populate unit cards, the price distribution histogram, and the payment plan calculator from `trending.json`'s **DLD registered transaction medians** clearly badged *"DLD Registered Median — confirm today's developer price"*.
4. **Dedicated WhatsApp Broadcast Message per Link:** Generate the exact emoji-structured WhatsApp share copy (mood emoji + uppercase title, location tagline, unit mix, per-type starting prices or DLD medians, payment plan & handover, EOI, bullet highlights, link pitch + URL, SWK Properties contact block, urgency closer) for every off-plan project, with one-tap Copy and Open in WhatsApp inside SWK OS (`OffPlanPage`, `ShareWithClient`) and inside the showcase's Share sheet.
5. **Full SWK-Branded Collateral Downloads Vault:** Every showcase offers one-tap downloads for **Brochure PDF**, **PowerPoint Deck (`.pptx`)**, **Payment Plan PDF**, and **Launch Film / Reel**, backed by public `/api/public/promo/:slug/<asset>` routes that serve verified SWK-branded files first and fall back to on-demand SWK-branded PDF/PPTX generation via upgraded `catalog-kit.ts`.
6. **Flagship Build — KYOMI Residences by ANAX:** Extract all real renders and architectural floor plans from Drive (`Kyomi brochure.pdf` + `KYOMI Floorplans.pdf`), seed ANAX Developments + KYOMI Residences in SWK OS, produce custom SWK-branded 16:9 Launch Film, 9:16 Vertical Reel, Brochure PDF, Editable PPTX Deck, and Payment Plan PDF, and export a standalone static bundle (`tools/offplan-export/`).
7. **Rich WhatsApp Link Previews (OpenGraph):** Server-side OG meta injection (`buildPromoOgMeta`) works for every off-plan project so pasted links render rich cover previews in WhatsApp.
8. **Direct CRM Lead Capture:** Retain and enhance the inline EOI/callback drawer posting to `POST /api/public/promo/:slug/enquiry` with anti-spoofing attribution and zero-leak protection.

### Non-Goals
- Modifying or deploying the separate `swkpropertiesuae.com` website repository or uploading directly to Cloudflare Pages (`swk-offplan`, whose upload JWT lives outside this environment).
- Removing or breaking `projects.swk.properties` links or `/api/public/offplan` auto-publishing.
- Building a mortgage underwriting engine or third-party bank API integration (keep a clean SWK Mortgage Advisory CTA card linking to WhatsApp / SWK advisory).
- Fabricating unverified developer launch prices, RERA escrow account numbers, or guaranteed rental yields (DLD registered medians are always explicitly badged as historical registered medians, never disguised as developer offers).

### Anti-Goals (Failure Conditions)
- **Portal Bloat:** Adding top multi-dropdown website navbars, massive agency sitemaps, cookie consent modals, or stacked floating widgets onto `/p/:slug`.
- **Contact / PII Leakage:** Any developer phone number (`800 ANAX`, `sales@anaxdevelopments.com`), personal advisor phone number, internal CRM note, owner PII, or brokerage commission leaking into the public API, HTML, WhatsApp message, Brochure PDF, PPTX, or Video.
- **Brand Misuse:** Violating SWK's 2026–2027 Corporate Brand Guidelines (distorted/cropped emblems, dark navy logos on dark photography without scrim, unapproved neon colors, missing `RERA ORN 51517 · DET LIC 1511391`).
- **Lead-Routing Spoofing:** Allowing an editable plaintext `?by=` query string to hijack `leads.owner_id` in CRM.
- **Broken Fallbacks:** Empty video boxes, 404 download buttons, or unfilterable blank unit grids for projects without custom showcase profiles.
- **Breaking Existing Tests:** Regressing `tests/uae-projects-catalog.ts` (Arts District R7 checks), `tests/launch-pages.ts`, `tests/client-leak.ts`, or `tests/zero-leak-superapp.ts`.

---

## 3. Approaches Considered

| Approach | Summary | Trade-offs |
|---|---|---|
| **Option 1 (Chosen): Live SWK OS Showcase Engine (`/p/:slug`) + Standalone Export** | Upgrade `/p/:slug` + `/api/public/promo/:slug/*` so every active off-plan project in SWK OS gets the mobile-first card-app showcase, dedicated WhatsApp broadcast copy, and live SWK-branded PDF/PPTX/video downloads; build KYOMI by ANAX as flagship with custom video/brochure/PPTX/payment plan + a reusable standalone static export builder (`tools/offplan-export/`). | Scales automatically to all 202+ existing projects and any future OS entry with zero manual redeploys; also outputs a self-contained Netlify/Cloudflare-ready static bundle per project (starting with KYOMI). Live OS URLs sit on `os.swk.properties/p/<slug>`. |
| **Option 2: Redesign `projects.swk.properties` (`tools/launch-pages/`) Only** | Replace `tools/launch-pages/site/lp/project-view.tsx` with the card-app UI and rebuild static Cloudflare Pages site. | Clean `projects.swk.properties/<slug>/` domain, but cannot be published without the external `swkpropertiesuae.com` repo checkout and Cloudflare upload JWT unavailable here. |
| **Option 3: Standalone Static Microsite Generator Only** | Build only a CLI script outputting standalone Netlify folders per project. | Fast standalone `*.netlify.app` drops, but breaks automatic coverage for all 202+ SWK OS projects and newly added listings. |

**Decision:** The owner selected **Option 1** — combining live automatic scale inside SWK OS with a standalone export bundle for KYOMI by ANAX (and future projects).

---

## 4. Brand, Contact & Compliance Constraints

### Official SWK Properties 2026–2027 Brand Tokens (from `SWK-Digital-Brand-Guidelines-2026-2027.pdf`)
- **Surfaces & Inks:**
  - Deep Architectural Navy: `#0E1925` (preloader, dark EOI & Downloads Vault cards, sticky dock, primary buttons)
  - Royal Logo Navy: `#0C2645` (primary headings & logo ink on light cards)
  - Midnight Slate: `#162436` (elevated dark cards/tiles)
  - Warm Stone Canvas: `#F6F4EF` (page background framing crisp `#FFFFFF` rounded cards)
  - Pure Canvas White: `#FFFFFF` (primary card surface & reversed text)
  - Architectural Silver: `#8997A4` (muted labels & secondary borders)
- **Accents:**
  - SWK Cerulean: `#1273C5` (primary links, interactive range fills, active status dot)
  - Coastal Cerulean: `#2A92CE` (secondary accent bars & editorial highlights)
  - SWK Luminous Sky: `#60C6F4` (high-contrast numbers & badges on `#0E1925` navy)
  - Champagne Rule: `#B5A180` (1px editorial hairlines, VIP gold badges, executive foil accents)
- **Typography** (all bundled locally via `@fontsource` in `package.json`, no fragile external font dependency in OS):
  - Display Editorial Serif: `Cormorant Garamond` (hero titles, cover headings)
  - UI & Body Sans: `Geist Variable` / `Inter` (cards, navigation pills, tracked uppercase eyebrows `0.18–0.24em`)
  - Technical Figures & Credentials: `JetBrains Mono Variable` (`font-variant-numeric: tabular-nums` for AED prices, sq.ft., percentages, drive times, `RERA ORN 51517 · DET LIC 1511391`)
- **Logos** (sourced from repo `public/brand/` and Drive `03_Complete-Digital-Brand-Suite-2026`):
  - Light cards (`#FFFFFF` / `#F6F4EF`): Full-Color Primary Horizontal SVG/PNG.
  - Dark cards (`#0E1925`) & Preloader / Video Slates: Reversed Horizontal and **Executive Champagne Gold** lockup / Circle Seal VIP Gold.
  - Strict lock-aspect scaling, ≥1× `W`-height clearspace, never dark logo on dark background without scrim.

### Contact & Zero-Leak Policy (from `src/shared/client-contact.ts`)
- Single canonical company sales contact across all public pages, collateral, and APIs:
  - **Company:** `SWK Properties LLC` (`إس دبليو كي العقارية`)
  - **Sales & Investment Desk:** `+971 55 155 4680` (WhatsApp `https://wa.me/971551554680`)
  - **Email:** `info@swkpropertiesuae.com`
  - **Address:** `25th Floor, Al Saqr Building, Sheikh Zayed Road, Dubai, UAE`
  - **Regulatory:** `RERA ORN 51517 · DET LIC 1511391`
- **Staff Attribution (`?by=<Staff>` + Signed `ref=` — Architect's Call):**
  - Keep `?by=<Staff>` human-readable so WhatsApp links look clean and display the sharing advisor's name while keeping the company's canonical phone (`+971 55 155 4680`) and email (`info@swkpropertiesuae.com`).
  - When generated inside SWK OS (`OffPlanPage.tsx` / `ShareWithClient.tsx`), links also include a compact HMAC-signed attribution parameter `ref=<userId>.<sig12>` (computed server-side with `APP_SECRET`, matching `brand-kit.ts`'s existing HMAC signing pattern).
  - On `POST /api/public/promo/:slug/enquiry`:
    - If `properties.promoter_id` is explicitly set (e.g., Arts District -> Shabib Siraj), attribute `owner_id`, `promoter_id`, `campaign_id`, and `notify()` exactly as before (preserving Arts District R7).
    - Else if a valid HMAC-signed `ref` token is passed, verify the signature and assign `leads.owner_id` + `notify()` to that verified staff user (only on newly created leads — never hijacking an existing lead).
    - If only an unsigned `?by=<Staff>` string is present (no `promoter_id` and no valid `ref`), do **not** trust it for `owner_id` assignment; log `"Shared via advisor: <Staff>"` in `leads.message` and route to the default company desk.
- **WhatsApp Broadcast Contact Block:** Includes `SWK PROPERTIES`, `📞 +971 55 155 4680`, and `✉️ info@swkpropertiesuae.com` (with an optional toggle in SWK OS if an advisor wants the phone line omitted for a broadcast). Every public response runs through `ourContactOnly()`.

---

## 5. Architecture & Detailed Component Design

### 5.1 Data Resolution, DLD Median Synthesis & Public Showcase API (`src/server/routes/promo.ts`)

#### Slug Resolution (Universal Off-Plan Coverage)
Update `resolvePromoProjectBySlug(rawSlug, staffBy?)` so it resolves **any active off-plan project** in SWK OS in priority order:
1. Direct `os-<id>` lookup (`^os-(\d+)$`) matching active off-plan `properties.id`.
2. Curated showcase profile slug lookup (`kyomi-by-anax`, `the-arts-district-by-binghatti`, etc.) matching `properties` by title/notes slug or `project_page_url` ending with `/<slug>/`.
3. `UAE_PROJECTS_BY_SLUG`, `LAUNCH_PAGES`, and `TRENDING` slug lookup matching `properties` (`is_off_plan = 1`).
4. Normalized title slug match across active off-plan rows in `properties` (`slugify(title)` or `slugify(project_name)`).

**Compatibility & Coexistence (Architect's Call):**
- Remove the `if (!promoterName) return null` rejection for active off-plan projects (`is_off_plan = 1`). Retain the `promoter_name` gate for non-off-plan properties so secondary/private inventory is never exposed on `/p/:slug`.
- Leave `properties.project_page_url` untouched for all existing 202 `LAUNCH_PAGES` projects (`projects.swk.properties/<slug>/`), and leave `project_page_url` **empty** on seeded `KYOMI Residences by ANAX` so it ALSO auto-appears on `projects.swk.properties/new/?p=os-<id>` via `/api/public/offplan`. Both `/p/:slug` (the primary SWK Premium Showcase & WhatsApp broadcast URL) and `projects.swk.properties` coexist with zero breaking changes to `tests/launch-pages.ts`.
- Existing Arts District R7 assertions (`promoter.name === 'Shabib Siraj'`, `promoter.phone === '+971 55 155 4680'`, `typologies.length === 3`, `videoUrl`, `brochureUrl`, CRM lead `promoter_id` + `campaign_id` attribution) remain 100% preserved.

#### Pricing & Unit Catalog Synthesis (Owner Decision: Option A — DLD Registered Medians)
For each resolved off-plan project, synthesize `showcase.unitCatalog` and `showcase.pricingSource` in clear precedence order:
1. **Curated Showcase Profile (`developer_launch`)** — e.g. `kyomi-by-anax` (10 residential typologies + retail from official Drive brochure/floorplans + launch guide prices) and `the-arts-district-by-binghatti` (3 launch typologies with exact payment schedules & Golden Visa bundle).
2. **Linked OS Child Units (`os_inventory`)** — if the property has active child rows in `units` with `sale_price > 0`, group them into interactive unit cards with floor/view/sqft/price.
3. **DLD Registered Transaction Medians (`dld_median`)** — for the 201 seeded `TRENDING` projects (including the ~132 without a published developer launch price list!), join `src/shared/uae-catalog/trending.json` (`prices[]`: per-bedroom median AED, median sq.ft., AED/sq.ft., 12-month sales count) and `launch-pages.json` (`homes[]`: floorplan sheets on `projects.swk.properties/<slug>/home-<k>.webp`, `start`, `plan[]`).
   - Every unit card, the Price Distribution Histogram, the Payment Plan Calculator, and the WhatsApp broadcast price line display an explicit disclosure badge when `pricingSource === 'dld_median'`: **`DLD Registered Median — confirm today's developer price`** (never masquerading as a developer offer).
   - If `launch-pages.json` ALSO has an advertised developer `start` price alongside DLD medians, display the developer starting price on the Hero badge (`From AED ...`) and mark per-bedroom breakdown rows with their DLD Registered Median disclosure.
4. **Single Starting Price / Manual Entry (`os_starting_price` or `on_request`)** — for brand-new off-plan projects added by staff in SWK OS without `trending.json` or child units, synthesize typology cards from `unit_mix` / `bedrooms` / `area_sqft` / `price` (or show `Price on Request` with a manual AED payment calculator slider if `price` is null).

#### Unified Showcase Payload (`GET /api/public/promo/:slug?by=<Staff>&ref=<signed>`)
Extends existing `PromoPayload` backward-compatibly (keeping `slug`, `theme`, `brandAssets`, `project`, `typologies`, `driveTimes`, `dldProof`, `promoter`) with structured `showcase` fields:
- `shortName`, `tagline`, `heroEmoji`, `configuration`, `totalUnitsLabel`, `dldProjectNo`, `constructionPct`, `statusBadge`, `pricingSource` (`'developer_launch' | 'os_inventory' | 'dld_median' | 'os_starting_price' | 'on_request'`), `pricingDisclosure`, `highlights[]`
- `kpis: Array<{ value: number | string; suffix?: string; label: string; sub?: string }>`
- `unitCatalog: ShowcaseUnit[]` (category, title, subtitle, view, levels, areaMinSqft, areaMaxSqft, internalSqft?, balconySqft?, priceAed, avgPriceAed?, pricePerSqft?, salesCount12m?, priceBasisLabel, unitsCount?, features[], floorPlans[], schedule?)
- `amenityGroups: Array<{ key, label, image?, items: string[] }>`
- `films: { launchUrl, reelUrl, posterUrl, reelPosterUrl?, durationSec?, slides: Array<{ url, caption }> }`
- `paymentSchedule: { label, headline, dldFeePct: 4, adminFeeNote?, milestones: Array<{ pct, label, timing?, phase: 'book'|'mid'|'hand'|'after' }> }`
- `goldenVisaBundle?: { enabled: boolean; title: string; subtitle: string; totalPriceAed: number; items: string[]; note: string }` (reusable optional card — enabled for Arts District's AED 2.15M 2-unit bundle and configurable for any future launch)
- `location: { area, summary, highlights[], mapCoords, googleMapsUrl, destinations: Array<{ name, mins, category?, note? }> }`
- `eoi: { headline, subtitle, tiers: Array<{ label, amount }>, priorityNote }`
- `downloads: { brochurePdf, paymentPlanPdf, presentationPptx, launchFilm, verticalReel }`
- `whatsappMessage`: pre-built ready-to-paste broadcast text via `buildOffPlanWhatsAppMessage(...)`.

#### Public Collateral Endpoints (Zero Auth, Rate-Limited, Strict Zero-Leak — Architect's Call)
Add three public collateral download endpoints under `src/server/routes/promo.ts`:
- `GET /api/public/promo/:slug/brochure.pdf`
- `GET /api/public/promo/:slug/payment-plan.pdf`
- `GET /api/public/promo/:slug/presentation.pptx`

**Strict Zero-Leak Resolution Priority:**
1. If a curated SWK-branded file exists on disk under `public/media/launches/<slug>/` (or `prop.<col>` points to a static `/media/launches/...` file checked into SWK OS), stream it directly with `Content-Disposition: attachment; filename="SWK-<slug>-<type>"` and `Cache-Control: public, max-age=3600`.
2. Else if `prop.<brochure_url|payment_plan_pdf_url|ppt_url>` points to a verified SWK-hosted URL on `https://projects.swk.properties/...`, redirect (`302`) to that SWK-branded asset.
3. Else dynamically generate the SWK-branded PDF or PPTX on demand via `buildCatalogBrochurePdf`, `buildPaymentPlanPdf`, or `buildCatalogDeckPptx` (using SWK's 2026–2027 Navy/Cerulean/Champagne theme + `clientContact(by)` + zero internal notes/commissions).
4. **Never stream unverified raw staff-uploaded `/api/files/*` PDFs/PPTXs publicly on `/p/:slug`** — protecting against accidental leakage of developer sales numbers (`800 ANAX`, `sales@...`) embedded inside raw developer PDFs. Staff-uploaded **photos/floor plans** stored in OS are proxied cleanly through `websitePhoto()` at `/api/public/promo/:slug/photo/:n` so newly added OS projects display real imagery without login.

---

### 5.2 Dedicated WhatsApp Broadcast Message Generator (`src/shared/whatsapp-offplan-message.ts`)

Shared pure module imported by backend (`promo.ts`) and frontend (`OffPlanPage.tsx`, `ShareWithClient.tsx`, `PromoterShowcasePage.tsx`).

**Exact Template Output:**
```text
{EMOJI} {UPPERCASE_PROJECT_TITLE} {EMOJI}
{POSITIONING_SUBTITLE} in {COMMUNITY}, {EMIRATE}

🏢 {UNIT_MIX_PIPES}
💰 {PRICING_BY_TYPOLOGY_PIPES}
📆 {PAYMENT_PLAN_LABEL} Payment Plan | Handover {HANDOVER}
🎯 EOI: {EOI_SUMMARY}

✨ Project Highlights
{TOP_6_HIGHLIGHTS_BULLET_SEPARATED} & more

👉 Explore full listing, unit finder, floor plans, photos, films, brochure, PPT & payment plan here:
🔗 {SHARE_URL}

📲 For inquiries, contact:
SWK PROPERTIES
📞 +971 55 155 4680
✉️ info@swkpropertiesuae.com

{CLOSER_LINE}
```

- **Dynamic Adaptation:**
  - Mood emoji chosen deterministically by project context: `🌊` (waterfront/maritime/island/beach/lagoon/creek), `🌿` (villa/townhouse/park/garden/woods), `🏙️` (business bay/downtown/szr/difc/tower), `✨` (boutique/modern/urban residences such as KYOMI).
  - Typology prices format as compact AED (`Studio from AED 560K | 1 BHK from AED 922K | 2 BHK from AED 1.6M`). When sourced from DLD registered medians (`pricingSource === 'dld_median'`), appends `(DLD median guide)` transparently so clients and agents know to verify current developer availability.
  - Contact block defaults to `SWK PROPERTIES` + `📞 +971 55 155 4680` + `✉️ info@swkpropertiesuae.com`, with an optional toggle in SWK OS to hide the phone line or show the advisor's name.
  - Closer line adapts to booking percentage (e.g., `Pay 10% and get priority allocation of units. Submit your EOI today!`).
- **SWK OS UI Integration (`OffPlanPage.tsx` & `ShareWithClient.tsx`):**
  - Upgrade the "Client page" panel in `OffPlanPage.tsx` so every off-plan project offers:
    - **Open Premium Showcase** (`/p/:slug?by=<Staff>&ref=<signed>`) — primary CTA
    - **Copy WhatsApp Broadcast** (1-tap copies full formatted emoji message with showcase link + toast)
    - **Send on WhatsApp** (`https://wa.me/?text=<encoded>`)
    - **Copy Showcase Link** + secondary link to **`projects.swk.properties`** (kept intact)
    - Expandable preview/edit box for tweaking the broadcast message before sending.
  - Add a "Use Off-Plan WhatsApp Broadcast format" option inside `ShareWithClient.tsx` when sharing an off-plan property.

---

### 5.3 Unified Mobile-First World-Class Deal Room UI (`src/web/pages/PromoterShowcasePage.tsx` + `src/web/components/showcase/*`)

Unify **all** `/p/:slug` routes (including KYOMI Residences by ANAX, The Arts District by Binghatti, all 202+ seeded launches, and newly created OS projects) under one modular, ultra-polished **mobile-first SWK Properties card-app** (`max-w-[500px]` centered single-column card stack over `#F6F4EF` Warm Stone canvas with subtle SWK emblem pattern on desktop side margins, `12px` vertical rhythm, `22px` card radius, `tabular-nums`, and silky spring animations via `motion`):

1. **SWK Branded Preloader:** Brief (`600ms`) `#0E1925` Deep Architectural Navy curtain with subtle Cerulean radial glow, floating **SWK Executive Champagne Gold** emblem, and project title reveal (skipped under `prefers-reduced-motion`).
2. **Sticky Glass Pill Navigation (`ShowcaseNav`):** Floating blurred white pill (`backdrop-filter: blur(18px)`) with circular Deep Navy SWK monogram (`#top`), horizontally scrollable active-tracked section pills (`Overview`, `Units`, `Amenities`, `Gallery`, `Films`, `Payment`, `Downloads`, `Location`, `EOI`), plus a Share button.
3. **Hero Card (`ShowcaseHero`):**
   - Pulsing SWK Cerulean `#1273C5` status pill (`Off-Plan` / `New Launch`) + location pill + compact SWK Full-Color horizontal lockup.
   - `Cormorant Garamond` H1 (`KYOMI Residences` + muted `by ANAX`) + 2-line architectural tagline.
   - Full-bleed rounded hero render (`aspect-[4/3]`) with dark bottom scrim and 3 frosted pills (`30/70 Payment Plan`, `From AED 560K`, `Handover Q4 2027`).
   - 3-column animated count-up KPI strip (`JetBrains Mono`), e.g. `10` Unit Types | `120` Residences | `5 min` To Blue Line Metro.
   - Dual full-width pill CTAs: Deep Navy `#0E1925` `Find your unit` (`#finder`) + outlined `WhatsApp`.
4. **Optional DLD Market Proof Card (`DldProofCard`):** Automatically rendered whenever `dldProof.length > 0` (preserving Arts District's 4 verified DLD/Ejari metric tiles, reusable for any flagship launch).
5. **Interactive Unit Finder & Residences List (`UnitFinderCard`):**
   - Explicit disclosure pill when `pricingSource === 'dld_median'`: *"DLD Registered Median — confirm today's developer price"*.
   - **Segmented View Filter** (when ≥2 views exist: e.g., `Any | Pool View | Skyline View | Community View`).
   - **Segmented Bedroom Filter** (`Any | Studio | 1 BR | 2 BR | 3+ BR | PH | Retail` — auto-filtered to categories present).
   - **Interactive Price Distribution Histogram + Dual-Handle Range Slider** (rendered whenever ≥2 priced unit entries exist) with live `Avg. price` readout in `JetBrains Mono`.
   - **Sort toggle** (`Price: low to high` / `Size: low to high`) + `Clear all` + `Show N results`.
   - **Unit Cards:** Architectural floor-plan thumbnail with `"Plan"` / `"N plans"` badge, floor/level tag, internal + balcony + total sq.ft., view pill, feature chips, price & basis label (`Starting from` / `DLD Median` / `Price on Request`), `Floor Plan` button (opens full-screen dark **Zoomable Floor Plan Lightbox** with multi-plan switcher & tap-to-zoom), and `Enquire` Deep Navy pill (unit-specific pre-filled WhatsApp message).
6. **Interactive Amenities Card (`AmenitiesCard`):**
   - Categorized pill tabs paired with a dynamic category render banner.
   - **Save Favorites Builder:** Tapping any amenity pill saves it (SWK Cerulean ring + check), revealing `"N saved · Ask about these on WhatsApp"` pre-filled with exact saved amenities.
   - **Inline Search:** Expandable search input filtering all amenities instantaneously.
7. **Gallery Card (`GalleryCard`):**
   - Featured render with `01 / N` counter, caption, tap-to-open **Full-Screen Dark Lightbox** (swipe/arrow nav + zoom), and horizontal thumbnail strip.
8. **Optional 3D / 360° Virtual Tour Card (`VirtualTourCard`):** Automatically rendered whenever `project.tourUrl` is present (preserving Arts District's 3D tour and supporting any Matterport/Kuula/3D embed on future projects).
9. **Films & Reel Card (`FilmsCard`):**
   - Segmented switcher: **`Launch Film (16:9)`** vs **`Vertical Reel (9:16)`** with custom poster, play trigger, and mute/unmute pill.
   - **Smart Fallback:** Projects without an MP4 render a smooth interactive **SWK Cinematic Story Reel** (Ken Burns motion across project photos + kinetic spec overlays + play/pause) so the Films section is never blank.
10. **Interactive Payment Plan Calculator (`PaymentCalculatorCard`):**
    - Split headline (`30/70`, *"Five milestones, then 70% on handover"*) + animated proportional bar (Deep Navy `Booking`, Cerulean `Construction`, Champagne `#B5A180` `Handover`, Luminous Sky `Post-Handover`).
    - **`Estimate for` unit `<select>` dropdown** + custom AED price slider — live animated recalculation of every milestone AED amount, `4% DLD Fee`, optional admin/registration fee note, and `Total Incl. 4% DLD`.
    - **Optional Golden Visa Bundle Mode (`GoldenVisaToggle`):** Automatically shown when `showcase.goldenVisaBundle?.enabled` is true (preserving Arts District's 2-Unit AED 2.15M Golden Visa Portfolio Bundle toggle inside the calculator, reusable on any qualifying project).
    - Direct CTAs: `Download Payment Plan PDF` + `Confirm Dates on WhatsApp`.
11. **SWK Executive Downloads Vault (`DownloadsVaultCard`):**
    - High-contrast Deep Architectural Navy `#0E1925` card with Champagne Rule `#B5A180` hairline and **SWK Executive Champagne Gold** badge (`SWK PRIVATE CLIENT PACK`).
    - Tactile one-tap downloads: **SWK Brochure PDF**, **Editable Presentation Deck (.pptx)**, **Payment Plan Schedule PDF**, plus **Launch Film (16:9 MP4)** and **Vertical Reel (9:16 MP4)** when available.
    - Built-in **`Copy WhatsApp Share Pack`** button opening a compact preview sheet with the exact formatted broadcast copy + one-tap Copy & Open WhatsApp.
12. **Destinations & Location (`LocationCard`):**
    - Sort toggle (`Nearest first` | `Category` | `A to Z`) across project landmarks with proportional Cerulean travel-time bars (`JetBrains Mono` minutes), location highlight pills, and `Open in Google Maps` pill.
13. **Dark EOI & Priority Allocation Card (`EoiCard`):**
    - `#0E1925` Deep Navy card with subtle Champagne/Cerulean glow, EOI tiers, `"Pay 10% and get priority allocation of units"`, primary white `Submit My EOI on WhatsApp`, outlined `Call SWK Properties`, and expandable **`Register EOI / Request Callback` inline form** posting to `POST /api/public/promo/:slug/enquiry`.
14. **SWK Advisory, Mortgage Guidance & Legal Card (`AdvisoryFooterCard`):**
    - Official SWK Properties Full-Color lockup, Advisor card (respects `?by=<Staff>` or default `Shabib Siraj`, always company phone/email), compact **UAE Mortgage Advisory** CTA card (`Ask SWK Mortgage Desk`), and regulatory footer (`SWK Properties LLC · RERA ORN 51517 · DET LIC 1511391 · 25th Floor, Al Saqr Building, Sheikh Zayed Road, Dubai, UAE` + concise disclaimer).
15. **Floating Bottom Dock (`FloatingDock`):**
    - Fixed `#0E1925` pill: `From AED ...` + quick `Pack` jump to `#downloads` + high-contrast white `Enquire` WhatsApp button.

---

### 5.4 Flagship Launch #1: KYOMI Residences by ANAX (`kyomi-by-anax`)

All data verified from Google Drive `Kyomi brochure.pdf` (28 pages), `KYOMI Floorplans.pdf` (123 pages), and DLD Project `#3575` / ANAX launch schedules:

- **Identity:** `KYOMI Residences by ANAX` · Slug: `kyomi-by-anax` · Developer: `ANAX Developments` (`ANAX`) · Community: `Warsan Fourth` (`ALWARSAN4`, International City Phase 2, Dubai) · Coordinates: `25.1545, 55.4175`
- **Building Specs:** Boutique Residential & Mixed-Use · `G+P+6` · `120 Residences + 3 Retail Spaces` · `Freehold` · Handover: **`Q4 2027`** · DLD Project `#3575`
- **Tagline:** *"Live Close to Everything — Boutique Modern Living in Warsan Fourth, Dubai"*
- **Unit Mix & Launch Guide Prices** (all architectural floor plans extracted directly from `KYOMI Floorplans.pdf`):
  - **Studio — Type 1** (55 units, `385 – 430 sq.ft.`): From `AED 560,000` (Pool / Skyline / Community Views; equipped kitchen, deep curved balcony)
  - **Studio — Type 2** (7 units, `411 – 540 sq.ft.`): From `AED 595,000` (Expanded studio layout with generous terrace)
  - **1 Bedroom — Type 1** (7 units, `796 – 899 sq.ft.`): From `AED 921,500`
  - **1 Bedroom — Type 2** (20 units, `971 – 1,151 sq.ft.`): From `AED 1,045,000` (Walk-in closet, expansive open-plan living)
  - **1 Bedroom — Type 3** (21 units, `776 – 802 sq.ft.`): From `AED 921,500` (2 baths, full-height glazing)
  - **1 Bedroom — Type 4** (6 units, `768 – 1,140 sq.ft.`): From `AED 935,000` (Powder room, 10.3m wrap-around balcony)
  - **1 Bedroom — Type 5** (1 unit, `803 sq.ft.`): From `AED 950,000` (Limited layout)
  - **1 Bedroom — Type 6** (1 unit, `912 sq.ft.`): From `AED 995,000` (Upper-floor 6th level layout)
  - **2 Bedroom — Type 1** (1 unit, `1,295 sq.ft.`): From `AED 1,600,000` (Rare boutique corner residence)
  - **2 Bedroom — Type 2** (1 unit, `1,363 sq.ft.`): From `AED 1,640,000` (Largest residence in KYOMI)
  - **Ground-Level Retail** (3 units, up to `1,348 sq.ft.`): Price on request
  *(Studio AED 560K, 1BR AED 921.5K, and 2BR AED 1.60M are verified launch starting prices; sub-type tiers carry clear "Indicative launch guide — confirm live developer inventory before booking" disclosure.)*
- **Verified 30/70 Payment Plan:**
  - `10%` — On Booking (+ 4% DLD + AED 5,000 Admin + AED 1,100 Registration)
  - `10%` — 1 Month After Booking
  - `5%` — March 2027
  - `5%` — September 2027
  - `70%` — On Completion (Q4 2027)
- **Visual Assets (`/public/media/launches/kyomi-by-anax/`):**
  - 12 optimized WebP architectural renders extracted from `Kyomi brochure.pdf` (pages 9, 10, 12, 13, 14, 15, 16, 17, 18, 21, 22, 23, 25).
  - 11 optimized WebP architectural floor plan sheets extracted from `KYOMI Floorplans.pdf` (Studio Types 1–2, 1BR Types 1–6, 2BR Types 1–2, Retail), cleanly preserving drawings, room dimensions, key plan, and area table.
- **Amenities (Brochure p.20 + Renders p.21–23):** Resort Swimming Pool, Kids' Pool, Sun Lounger Deck, Timber Pergola Dining Lounge, Panoramic Glass Indoor Gym, Outdoor Fitness Area, Outdoor Yoga Deck, Zen Garden, Showers & Changing Rooms, Rooftop Open-Air Amphitheatre / Outdoor Cinema, Residents' Designer Lounge, Children's Play Zone, Grand Marble Reception Lobby, Bronze Elevator Lobby, 3 Ground-Level Retail Outlets, Fully Equipped Kitchens.
- **20 Verified Drive Times (Brochure p.7):** Life Medical Center (`3 min`), Upcoming Blue Line Metro (`5 min`), Union Coop (`10 min`), University of Birmingham Dubai (`11 min`), Dragon Mart (`11 min`), Aster Speciality Clinic (`11 min`), Fakeeh University Hospital (`11 min`), City Centre Mirdif (`12 min`), NMC DIC Clinic (`12 min`), GEMS Wellington Academy (`16 min`), Our Own High School (`17 min`), University of Dubai (`17 min`), Dubai Safari Park (`18 min`), IMG Worlds (`19 min`), Dubai International Airport (`25 min`), Dubai Mall & Downtown (`26 min`), Global Village (`26 min`), DIFC (`31 min`), Kite Beach (`40 min`), Al Maktoum International Airport (`45 min`).

---

### 5.5 Custom Collateral & Standalone Export Pipeline (`tools/offplan-export/`)

A reusable generator suite inside `SWKOS` (`tools/offplan-export/`) to generate bespoke SWK collateral packs and standalone static microsites for **KYOMI by ANAX** and **any future off-plan project**:

1. **Asset Extraction (`extract-kyomi-assets.py`):** Extracts optimized WebP renders from Drive `Kyomi brochure.pdf` and representative typology floor plans from `KYOMI Floorplans.pdf` into `public/media/launches/kyomi-by-anax/`.
2. **SWK Bespoke Brochure PDF (`build-brochure.py`):** 10-page A4 landscape editorial PDF styled in SWK 2026–2027 Corporate Brand Identity (`#0E1925`, `#1273C5`, `#B5A180`, `#F6F4EF`, `Cormorant Garamond` + `Manrope` + `JetBrains Mono`) with SWK Executive Champagne Gold cover lockup, full-bleed architectural photography, project specs, unit mix & pricing, curated floor plans, visual 30/70 payment breakdown & DLD table, photo gallery spread, amenities, 20-landmark connectivity bars, and SWK Properties back cover with QR code + `RERA ORN 51517 · DET LIC 1511391` (zero ANAX sales contacts).
3. **SWK Bespoke Payment Plan PDF (`build-payment-plan.py`):** 2-page A4 executive schedule with visual 30/70 bar, 5-milestone AED table across Studio / 1BR / 2BR, 4% DLD + registration fee summary, escrow & mortgage advisory, QR code, and SWK contact footer.
4. **SWK Editable PowerPoint Deck (`build-deck.py`):** 10-slide 16:9 native editable `.pptx` (editable text, tables, shapes, embedded crisp renders & floor plans, visual payment chart, drive-time table, SWK Executive Gold cover & closing QR slide, speaker notes).
5. **Custom Launch Video (16:9 `film.mp4`) & Vertical Reel (9:16 `reel.mp4`) (`build-video.py`):** Smooth 25fps H.264 MP4s (1280×720 landscape ~30s ≤4.5 MB & 720×1280 vertical ~26s ≤3.5 MB, `+faststart`) with gentle Ken Burns moves across KYOMI's renders, SWK Executive Gold opening/closing slates, kinetic Deep Navy + Champagne typography overlays (location, unit mix, starting prices, animated 30/70 payment graphic, Q4 2027 handover), and synthesized warm ambient music track.
6. **Standalone Static Microsite Exporter (`build-standalone.mjs`):**
   - Compiles any project's `ShowcasePayload` + collateral into a self-contained static directory (`exports/<slug>/`, **gitignored** — Architect's Call so binaries aren't duplicated in git):
     - `index.html` (complete interactive mobile-first SWK showcase — identical experience to `/p/:slug` with zero backend dependency; EOI/WhatsApp buttons route directly to `+971 55 155 4680`, and Downloads Vault links to local relative `./assets/...`),
     - `assets/brochure.pdf`, `assets/presentation.pptx`, `assets/payment-plan.pdf`, `assets/film.mp4`, `assets/reel.mp4`, `assets/images/*`, `assets/floorplans/*`,
     - `whatsapp-message.txt` (ready-to-paste WhatsApp broadcast text),
     - `_headers` / `netlify.toml` (clean caching & MIME headers for instant Netlify or Cloudflare Pages drag-and-drop).
   - **Git & Container Hygiene (Architect's Call):** Commit lean, mobile-optimized KYOMI launch assets (~10–15 MB total) under `public/media/launches/kyomi-by-anax/` so `/p/kyomi-by-anax` works out of the box in any SWK OS deploy; keep `exports/` in `.gitignore` and have CI tests verify `build-standalone.mjs` into a temp directory.

### 5.6 SWK OS Integration, Seeding & Verification
- Add `ANAX` (`ANAX Developments`) to `src/shared/uae-catalog/developers.ts`.
- Create an idempotent seeder `seedShowcaseLaunches()` (invoked in `src/server/startup-data.ts` after `applyLaunchPages()`) that inserts `KYOMI Residences by ANAX` into `properties` (linked to `ANAX` developer & `ALWARSAN4` community, `is_off_plan = 1`, `status = 'Off-Plan'`, `project_page_url = null`, with all extracted renders, floor plans, film/reel, brochure, PPTX, and payment plan PDF) **without altering `UAE_OFFPLAN_PROJECTS.length` or `LAUNCH_PAGES.length`** so `tests/launch-pages.ts` stays 100% green.
- Upgrade `catalog-kit.ts` default SWK theme (`swk_corporate` / `DEFAULT_BROCHURE_THEME`) to align with the 2026–2027 Brand Guidelines tokens (`#0E1925`, `#1273C5`, `#B5A180`, `#F6F4EF`) while preserving existing theme presets and unit tests.
- Add automated test suite `tests/offplan-showcase.ts` covering:
  - `/api/public/promo/kyomi-by-anax` (11 unit entries, 5-milestone 30/70 plan, 20 drive times, WhatsApp broadcast text, download URLs, strict `onlyOurContact` zero-leak check).
  - `/api/public/promo/<seeded-dld-median-slug>` (verifies `pricingSource === 'dld_median'`, explicit disclosure string, synthesized unit cards from `trending.json`, and valid `brochure.pdf`, `payment-plan.pdf`, `presentation.pptx` 200 OK binary responses).
  - `/api/public/promo/os-<new-id>` (newly added staff off-plan project resolves without `promoter_name` and serves dynamic PDF/PPTX).
  - `/api/public/promo/the-arts-district-by-binghatti` (all existing R7 checks + `goldenVisaBundle` + `dldProof` + `tourUrl` preserved).
  - `?by=Tariq%20Khan` (updates advisor display name while keeping `+971 55 155 4680` & `info@swkpropertiesuae.com`; unsigned `?by=` does NOT hijack `leads.owner_id`, while HMAC-signed `ref=` assigns `owner_id` cleanly on new leads).
  - Standalone exporter (`build-standalone.mjs`) builds cleanly into a temp dir with zero missing asset files and zero external developer contacts.

---

## 6. Decisions Made vs. Left to the Builder

### Decided by Owner
- **Architecture (Option 1):** Live SWK OS Showcase Engine (`/p/:slug` + public collateral endpoints) + reusable Standalone Export Builder (`tools/offplan-export/`).
- **Flagship Launch:** KYOMI Residences by ANAX using Google Drive `Kyomi brochure.pdf` and `KYOMI Floorplans.pdf`.
- **Pricing on the ~132 projects without a developer price list (Option A):** Populate unit cards, price histogram, and payment calculator from `trending.json`'s DLD registered transaction medians, clearly badged *"DLD Registered Median — confirm today's developer price"*.
- **Arts District Unification (Option A):** Unify `/p/the-arts-district-by-binghatti` into the new mobile-first SWK card-app while carrying over DLD Market Proof, Golden Visa 2-Unit Bundle toggle, and 3D Tour as reusable optional cards.
- **WhatsApp Broadcast:** Dedicated per-project emoji broadcast template matching the owner's format, wired into SWK OS and every showcase.

### Architect's Calls (Settled for Consistency & Security — Override Anytime)
1. **Coexistence with `projects.swk.properties`:** Keep `properties.project_page_url` untouched (`projects.swk.properties` stays intact for existing 202 projects, and KYOMI leaves `project_page_url` empty so it also auto-lists on `projects.swk.properties/new/?p=os-<id>`), while `/p/:slug` becomes the primary "Premium Showcase" link and WhatsApp broadcast URL in `OffPlanPage.tsx`.
2. **Signed Lead Attribution (`ref=`):** Keep `?by=<Staff>` readable for advisor display on links, and pair SWK OS-generated links with a compact HMAC-signed `ref=<uid>.<sig>` token so CRM lead ownership (`leads.owner_id`) can only be routed by verified staff links or `properties.promoter_id` — never spoofed by editing `?by=` in the URL.
3. **Strict Zero-Leak Collateral Precedence:** Public `/api/public/promo/:slug/<pdf|pptx>` routes serve verified SWK-branded launch files first, redirect to `projects.swk.properties` assets second, and fall back to on-demand SWK `catalog-kit.ts` generation — never streaming raw unverified `/api/files/*` PDFs publicly so developer sales contacts never leak.
4. **Git Hygiene for Binaries:** Commit lean, mobile-optimized KYOMI launch media (~10–15 MB total) under `public/media/launches/kyomi-by-anax/` for instant SWK OS deployment; gitignore `exports/` so standalone Netlify/Cloudflare folders are built on demand without duplicating binaries in git.

### Left to the Builder (Implementation Plan Details)
- Exact internal component file split under `src/web/components/showcase/`.
- Exact PDF rendering library choice for custom KYOMI brochure/payment-plan generation (Playwright Chromium print vs Python HTML-to-PDF) and FFmpeg encoding flags to hit mobile-fast video targets (≤4.5 MB film, ≤3.5 MB reel).
- Exact WebP compression resolutions/quality levels to keep `public/media/launches/kyomi-by-anax/` razor-sharp yet lean.
- Exact micro-interaction springs and breakpoints within the 480–500px mobile-first frame.
