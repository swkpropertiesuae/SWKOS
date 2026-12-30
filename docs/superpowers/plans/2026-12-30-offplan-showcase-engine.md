# SWK Properties Off-Plan Showcase Engine (`/p/:slug`) & Standalone Export Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a universal mobile-first SWK Properties off-plan showcase engine at `/p/:slug` (covering all 202+ seeded launches, newly added OS projects, and unified Binghatti Arts District) paired with a dedicated WhatsApp broadcast formatter, SWK-branded Brochure PDF / PPTX / Payment Plan PDF / Film & Reel downloads, **KYOMI Residences by ANAX** as flagship launch #1 from Drive PDFs, and a reusable standalone Netlify/Cloudflare static exporter.

**Architecture:** Extend SWK OS's existing public showcase route (`/p/:slug` + `/api/public/promo/:slug`) with universal off-plan resolution, DLD registered median synthesis from `trending.json`, HMAC-signed staff lead attribution (`ref=`), and zero-leak public collateral download routes backed by `catalog-kit.ts` and curated `/media/launches/<slug>/` packs. Replace `PromoterShowcasePage.tsx` with a modular 500px mobile-first SWK 2026–2027 card-app under `src/web/components/showcase/`, wire one-tap WhatsApp broadcast sharing into `OffPlanPage.tsx` and `ShareWithClient.tsx`, and add a Python + Node media/export generator under `tools/offplan-export/`.

**Tech Stack:** TypeScript 5.9, React 19, Vite 7, Tailwind CSS v4, `motion` (Framer Motion), Fastify 5, SQLite/PostgreSQL (`better-sqlite3` / `pg`), `pdf-lib`, `zod`, `@fontsource/cormorant-garamond`, `@fontsource-variable/geist`, `@fontsource-variable/jetbrains-mono`, Python 3.12 via `uv` (`pymupdf`, `pillow`, `python-pptx`, `segno`, `imageio-ffmpeg` / `ffmpeg`), Playwright Chromium.

**Spec:** [docs/superpowers/specs/2026-12-30-offplan-showcase-engine-design.md](../specs/2026-12-30-offplan-showcase-engine-design.md)

## Global Constraints

- Official SWK 2026–2027 Brand Palette: `#0E1925` Deep Architectural Navy, `#0C2645` Royal Logo Navy, `#162436` Midnight Slate, `#1273C5` SWK Cerulean, `#2A92CE` Coastal Cerulean, `#60C6F4` Luminous Sky, `#8997A4` Architectural Silver, `#B5A180` Champagne Rule, `#F6F4EF` Warm Stone, `#FFFFFF` Pure Canvas White.
- Official SWK Typography: `Cormorant Garamond` (display serif), `Geist Variable` / `Inter` (UI & body sans), `JetBrains Mono Variable` (`tabular-nums` for AED prices, sq.ft., percentages, drive times, `RERA ORN 51517 · DET LIC 1511391`).
- Single Canonical Client Contact (`src/shared/client-contact.ts`): `SWK Properties LLC` (`إس دبليو كي العقارية`), `+971 55 155 4680` (`https://wa.me/971551554680`), `info@swkpropertiesuae.com`, `25th Floor, Al Saqr Building, Sheikh Zayed Road, Dubai, UAE`, `RERA ORN 51517`, `DET LIC 1511391`. Every public payload and WhatsApp string must pass `ourContactOnly()`.
- Zero Developer Contact / PII Leakage: Never expose `800 ANAX`, `sales@anaxdevelopments.com`, personal advisor phone numbers, internal CRM `notes`, owner PII, or brokerage commission in public APIs, HTML, PDFs, PPTXs, or videos. Never stream unverified `/api/files/*` PDFs publicly on `/p/:slug`.
- Zero Regression on Existing Tests: `tests/launch-pages.ts`, `tests/uae-projects-catalog.ts` (including Arts District R7 assertions), and `tests/client-leak.ts` must remain 100% passing. Do not alter `UAE_OFFPLAN_PROJECTS.length` or `LAUNCH_PAGES.length`, and leave `properties.project_page_url` untouched on existing projects and `null` on seeded KYOMI.
- Git Hygiene: Commit lean, mobile-optimized KYOMI launch media (~10–15 MB total: WebP renders/floorplans, ≤4.5 MB 16:9 film, ≤3.5 MB 9:16 reel, SWK brochure PDF, PPTX, payment plan PDF) in `public/media/launches/kyomi-by-anax/`. Gitignore `exports/` so standalone bundles do not duplicate binaries in git.

## Review Focus

1. **Sparse newly added OS off-plan project (`price: null`, no `trending.json` entry, no `amenities`, no `video_url`, no `payment_plan`)**: `/api/public/promo/os-<id>` must return `200 OK`, `pricingSource: 'on_request'`, usable manual payment slider, valid `200 OK` dynamic PDF/PPTX downloads, and clean WhatsApp broadcast text without `NaN`, `undefined`, or `AED 0` (pinned in Task 1 & Task 4).
2. **URL-tampered `?by=` / forged `ref=` spoofing on `POST /api/public/promo/:slug/enquiry`**: Editing `?by=Admin` or submitting a forged `ref=1.deadbeef1234` must NEVER assign `leads.owner_id` to an arbitrary staff user and must never leak non-company phones/emails; only `properties.promoter_id` or a valid HMAC-signed `ref` assigns `owner_id` (pinned in Task 1 & Task 4).
3. **Developer contacts inside DB text or raw staff-uploaded PDFs (`/api/files/:id/download`)**: If `description`, `notes`, or `brochure_url` holds `800 ANAX`, `sales@anaxdevelopments.com`, `+971 50 999 8888`, or `/api/files/99/download`, public API, WhatsApp copy, and `/api/public/promo/:slug/brochure.pdf` must scrub all external contacts and fall back to SWK-generated PDFs rather than streaming raw `/api/files/*` attachments (pinned in Task 2 & Task 4).
4. **DLD registered median transparency on ~132 price-list-less projects**: Seeded `TRENDING` projects without a developer `start` price must return `pricingSource: 'dld_median'`, explicit disclosure `"DLD Registered Median — confirm today's developer price"`, and append `(DLD median guide)` in the WhatsApp broadcast price line (pinned in Task 1 & Task 4).
5. **Mobile `390×844` layout, interactive controls & standalone export integrity**: `/p/kyomi-by-anax`, `/p/the-arts-district-by-binghatti`, a DLD-median project, and `exports/kyomi-by-anax/index.html` must render with zero horizontal overflow (`scrollWidth <= innerWidth`), zero console/page errors, zero broken images (`naturalWidth > 0`), working Unit Finder / Floor Plan Lightbox / Amenity Favorites / Payment Calculator / Downloads Vault, and zero missing relative assets in the standalone export (pinned in Task 7 & Task 8).

---

## File Structure

### Shared Modules
- Create: `src/shared/offplan-showcase.ts` — canonical TypeScript types (`ShowcasePayload`, `ShowcaseUnit`, `ShowcaseMilestone`, `PricingSource`, `GoldenVisaBundle`, etc.) + URL/slug helpers (`showcaseUrl`, `normalizeShowcaseSlug`).
- Create: `src/shared/whatsapp-offplan-message.ts` — pure `buildOffPlanWhatsAppMessage()` formatter producing the exact SWK emoji broadcast template.
- Modify: `src/shared/uae-catalog/developers.ts` — register `ANAX` (`ANAX Developments`).
- Modify: `src/shared/brochure-theme.ts` — align `swk_corporate` / `DEFAULT_BROCHURE_THEME` accent/surface/primary hexes to SWK 2026–2027 tokens (`#0E1925`, `#1273C5`, `#F6F4EF`, `#0C2645`).

### Backend & Seeding
- Create: `src/server/lib/showcase-ref.ts` — HMAC `signShowcaseRef(userId)` & `verifyShowcaseRef(token)` using `config.secret`.
- Create: `src/server/domain/showcase-profiles/kyomi-by-anax.ts` — verified KYOMI Residences by ANAX data (11 unit entries, 30/70 5-milestone plan, 20 drive times, categorized amenities, 12 renders, 11 floor plans, collateral paths).
- Create: `src/server/domain/showcase-profiles/the-arts-district-by-binghatti.ts` — unified Arts District profile (3 typologies with schedules, DLD Market Proof, Golden Visa 2-unit bundle, 3D tour, drive times, brandAssets).
- Create: `src/server/domain/showcase-profiles/index.ts` — profile registry lookup by slug.
- Create: `src/server/domain/showcase-seed.ts` — idempotent `seedShowcaseLaunches()` seeding `KYOMI Residences by ANAX` into `properties` (`project_page_url = null`).
- Modify: `src/server/startup-data.ts` — invoke `seedShowcaseLaunches()` after `applyLaunchPages()`.
- Modify: `src/server/routes/promo.ts` — universal off-plan resolution, DLD median unit synthesis from `trending.json` + `launch-pages.json`, signed `ref=` verification & `/api/promo/sign-link`, public `brochure.pdf` / `payment-plan.pdf` / `presentation.pptx` / `photo/:n` endpoints, universal `buildPromoOgMeta()`.
- Modify: `src/server/app.ts` — allow `/p/os-:id` and `?by=` query params cleanly in OG meta injection.

### Frontend Deal Room & SWK OS Share UI
- Create: `src/web/components/showcase/showcase.css` — SWK 2026–2027 CSS tokens, preloader animation, glass sticky nav, dual range slider, tabular-nums, Ken Burns story fallback keyframes.
- Create: `src/web/components/showcase/ShowcasePreloader.tsx` — 600ms `#0E1925` curtain with SWK Gold emblem.
- Create: `src/web/components/showcase/ShowcaseNav.tsx` — sticky blurred pill nav with section tracking & Share button.
- Create: `src/web/components/showcase/ShowcaseHero.tsx` — status/location pills, SWK Full-Color lockup, Cormorant title, hero render + 3 floating pills, animated count-up KPIs, dual CTAs.
- Create: `src/web/components/showcase/DldProofCard.tsx` — reusable optional DLD Market Proof metric grid.
- Create: `src/web/components/showcase/UnitFinderCard.tsx` — view/bedroom segmented filters, price histogram + dual range slider, DLD median disclosure banner, sort toggle, unit cards.
- Create: `src/web/components/showcase/FloorPlanLightbox.tsx` — dark full-screen multi-plan viewer with tap-to-zoom & area specs.
- Create: `src/web/components/showcase/AmenitiesCard.tsx` — themed category tabs + dynamic banner + inline search + interactive saved-favorites WhatsApp builder.
- Create: `src/web/components/showcase/GalleryCard.tsx` — featured render (`01 / N`), thumbnail strip, dark zoom lightbox.
- Create: `src/web/components/showcase/VirtualTourCard.tsx` — reusable optional 3D / 360° virtual tour embed card.
- Create: `src/web/components/showcase/FilmsCard.tsx` — 16:9 Launch Film / 9:16 Vertical Reel switcher + Ken Burns Story Reel fallback.
- Create: `src/web/components/showcase/PaymentCalculatorCard.tsx` — proportional split bar, unit `<select>` + custom price slider, milestone AED table + 4% DLD, optional Golden Visa 2-unit bundle toggle.
- Create: `src/web/components/showcase/DownloadsVaultCard.tsx` — Deep Navy & Champagne Gold collateral vault (Brochure PDF, PPTX, Payment Plan PDF, Film, Reel) + Copy WhatsApp Share Pack trigger.
- Create: `src/web/components/showcase/LocationCard.tsx` — Nearest / Category / A–Z toggle, Cerulean travel-time bars, highlights, Google Maps link.
- Create: `src/web/components/showcase/EoiCard.tsx` — Deep Navy EOI priority allocation card + expandable inline CRM callback/EOI form.
- Create: `src/web/components/showcase/AdvisoryFooterCard.tsx` — SWK lockup, advisor card (`?by=`), Mortgage Desk CTA, RERA ORN 51517 · DET LIC 1511391 regulatory footer.
- Create: `src/web/components/showcase/FloatingDock.tsx` — bottom dark pill (`From AED ...` + `Pack` + `Enquire`).
- Create: `src/web/components/showcase/ShareBroadcastModal.tsx` — editable WhatsApp broadcast preview + 1-tap Copy & Open WhatsApp.
- Modify: `src/web/pages/PromoterShowcasePage.tsx` — compose the unified 500px mobile-first SWK card-app from `src/web/components/showcase/*`.
- Modify: `src/web/pages/swk/OffPlanPage.tsx` — upgrade "Client page" panel with Premium Showcase `/p/:slug`, Copy WhatsApp Broadcast, Send on WhatsApp, signed `ref=`, and secondary `projects.swk.properties` link.
- Modify: `src/web/components/ShareWithClient.tsx` — add Off-Plan WhatsApp Broadcast format option when sharing off-plan properties.

### Media, Collateral & Standalone Static Export (`tools/offplan-export/`)
- Create: `tools/offplan-export/kyomi-spec.json` — canonical machine-readable input manifest for KYOMI asset & collateral builders.
- Create: `tools/offplan-export/extract-kyomi-assets.py` — extracts 12 renders & 11 floor plans from Drive PDFs to `public/media/launches/kyomi-by-anax/`.
- Create: `tools/offplan-export/build-brochure.py` — builds SWK 2026–2027 10-page landscape Brochure PDF via Playwright Chromium print.
- Create: `tools/offplan-export/build-payment-plan.py` — builds SWK 2-page A4 Payment Plan Schedule PDF via Playwright Chromium print.
- Create: `tools/offplan-export/build-deck.py` — builds SWK 10-slide editable 16:9 PowerPoint `.pptx` via `python-pptx`.
- Create: `tools/offplan-export/build-video.py` — builds SWK-branded 16:9 `film.mp4` and 9:16 `reel.mp4` with Ken Burns motion, kinetic typography, animated 30/70 chart, and synthesized ambient audio.
- Create: `tools/offplan-export/build-standalone.mjs` — compiles any project's showcase payload + collateral into a self-contained Netlify/Cloudflare folder (`exports/<slug>/`).
- Create: `tools/offplan-export/README.md` — concise operator usage guide.
- Modify: `.gitignore` — add `exports/`.

### Tests
- Create: `tests/offplan-showcase-unit.ts` — unit tests for `whatsapp-offplan-message.ts` and `showcase-ref.ts`.
- Create: `tests/offplan-showcase.ts` — full Fastify integration tests (KYOMI, DLD median project, sparse `os-<id>`, Arts District R7, signed/unsigned `?by=`/`ref=`, public PDF/PPTX/photo endpoints, zero-leak checks).
- Create: `tests/offplan-standalone-export.ts` — builds KYOMI standalone export into temp dir and verifies HTML, all local asset files, MIME headers, `whatsapp-message.txt`, and zero developer contact leaks.

---

### Task 1: Shared Showcase Types, WhatsApp Broadcast Formatter & Signed Ref Attribution

**Files:**
- Modify: `.gitignore`
- Create: `src/shared/offplan-showcase.ts`
- Create: `src/shared/whatsapp-offplan-message.ts`
- Create: `src/server/lib/showcase-ref.ts`
- Test: `tests/offplan-showcase-unit.ts`

**Interfaces:**
- Consumes: `clientContact`, `ourContactOnly` from `src/shared/client-contact.ts`; `SWK_COMPANY_EMAIL`, `SWK_COMPANY_PHONE`, `SWK_RERA_ORN`, `SWK_TRADE_LICENSE`, `SWK_COMPANY_ADDRESS` from `src/shared/corporate-footer.ts`; `config.secret` from `src/server/config.ts`.
- Produces:
  - `src/shared/offplan-showcase.ts`: `PricingSource`, `ShowcaseUnitCategory`, `ShowcaseFloorPlan`, `ShowcaseUnit`, `ShowcaseAmenityGroup`, `ShowcaseMilestone`, `ShowcaseDestination`, `GoldenVisaBundle`, `ShowcaseBlock`, `PromoShowcasePayload`, `normalizeShowcaseSlug(raw: string): string`, `showcasePath(slug: string, opts?: { by?: string | null; ref?: string | null }): string`
  - `src/shared/whatsapp-offplan-message.ts`: `WhatsAppBroadcastInput`, `WhatsAppBroadcastOptions`, `buildOffPlanWhatsAppMessage(input: WhatsAppBroadcastInput, opts?: WhatsAppBroadcastOptions): string`, `pickProjectMoodEmoji(text: string): string`, `formatCompactAed(aed: number): string`
  - `src/server/lib/showcase-ref.ts`: `signShowcaseRef(userId: number): string`, `verifyShowcaseRef(token: unknown): number | null`

- [ ] **Step 1: Ensure dependencies are installed and `.gitignore` ignores `exports/`**

Run `npm ci` in `/home/antigravity/swkpropertiesuae/SWKOS` if `node_modules/.bin/tsx` is missing, and add `exports/` to `.gitignore`.

- [ ] **Step 2: Write the failing unit test `tests/offplan-showcase-unit.ts`**

Create `tests/offplan-showcase-unit.ts` asserting:
- `buildOffPlanWhatsAppMessage` for KYOMI by ANAX emits:
  - `✨ KYOMI RESIDENCES BY ANAX ✨`
  - `🏢 Studio | 1 BHK | 2 BHK | Retail`
  - `💰 Studio from AED 560K | 1 BHK from AED 922K | 2 BHK from AED 1.6M`
  - `📆 30/70 Payment Plan | Handover Q4 2027`
  - `🎯 EOI:` line, `✨ Project Highlights` with `•` separators, `🔗 https://os.swk.properties/p/kyomi-by-anax`, `SWK PROPERTIES`, `📞 +971 55 155 4680`, `✉️ info@swkpropertiesuae.com`, and `Pay 10% and get priority allocation of units. Submit your EOI today!`
- `includePhone: false` omits the `📞` line cleanly while retaining `SWK PROPERTIES` and `✉️ info@swkpropertiesuae.com`.
- Waterfront project (`Maritime City`) picks `🌊`; villa/garden project picks `🌿`; Business Bay/Downtown tower picks `🏙️`.
- DLD median pricing (`pricingSource: 'dld_median'`) appends `(DLD median guide)` on the `💰` line.
- Sparse project (`fromPrice: null`, empty typologies, empty highlights, empty payment plan) contains NO `NaN`, `undefined`, or `AED 0`, and prints `Prices on request`.
- Any external developer phone/email passed inside subtitle/highlights (e.g. `800 ANAX`, `+971 50 999 8888`, `sales@anaxdevelopments.com`) is scrubbed via `ourContactOnly()`.
- `signShowcaseRef(42)` returns `42.<12-hex-chars>`, `verifyShowcaseRef(signed)` returns `42`, and tampered tokens (`42.000000000000`, `43.<sig-of-42>`, `""`, `null`) all return `null`.

- [ ] **Step 3: Run unit test to verify it fails**

Run: `npx tsx tests/offplan-showcase-unit.ts`
Expected: FAIL (`Cannot find module '../src/shared/whatsapp-offplan-message'`).

- [ ] **Step 4: Implement `src/shared/offplan-showcase.ts`, `src/shared/whatsapp-offplan-message.ts`, and `src/server/lib/showcase-ref.ts`**

- `src/shared/offplan-showcase.ts`: Define clean strict interfaces matching Spec §5.1, plus `normalizeShowcaseSlug` (lowercased kebab-case) and `showcasePath` (formats `/p/<slug>` with optional URL-encoded `by` and `ref` params).
- `src/shared/whatsapp-offplan-message.ts`: Implement `formatCompactAed` (`>= 1_000_000` -> `AED 1.6M`, `>= 1_000` -> `AED 560K` rounding cleanly), `pickProjectMoodEmoji`, and `buildOffPlanWhatsAppMessage` matching the exact Spec §5.2 line order and wrapping final text in `ourContactOnly()` (plus stripping `800 ANAX` / `800-2629` developer toll-free numbers).
- `src/server/lib/showcase-ref.ts`: Use Node `crypto.createHmac('sha256', config.secret)` with constant-time `crypto.timingSafeEqual` over `showcase-ref:${userId}` returning `${userId}.${hex.slice(0, 12)}`.

- [ ] **Step 5: Run unit test to verify it passes**

Run: `npx tsx tests/offplan-showcase-unit.ts`
Expected: PASS (`offplan-showcase-unit: ok`).

- [ ] **Step 6: Commit**

```bash
git add .gitignore src/shared/offplan-showcase.ts src/shared/whatsapp-offplan-message.ts src/server/lib/showcase-ref.ts tests/offplan-showcase-unit.ts
git commit -m "feat(showcase): add off-plan showcase types, WhatsApp broadcast formatter & signed ref helper"
```

---

### Task 2: KYOMI Residences by ANAX Official Asset Extraction & Custom SWK Collateral Pack (`tools/offplan-export/`)

**Files:**
- Create: `tools/offplan-export/kyomi-spec.json`
- Create: `tools/offplan-export/extract-kyomi-assets.py`
- Create: `tools/offplan-export/build-brochure.py`
- Create: `tools/offplan-export/build-payment-plan.py`
- Create: `tools/offplan-export/build-deck.py`
- Create: `tools/offplan-export/build-video.py`
- Create: `public/media/launches/kyomi-by-anax/` (12 WebP renders, 11 WebP floorplans, `brochure.pdf`, `payment-plan.pdf`, `presentation.pptx`, `film.mp4`, `reel.mp4`, `og.jpg`)
- Test: Verification command checking all generated artifacts, sizes, PDF/PPTX zero-leak, and video streams.

**Interfaces:**
- Consumes: Drive PDFs staged in scratch (`kyomi-brochure.pdf`, `kyomi-floorplans.pdf`) + official SWK logos from `public/brand/` (`swk-logo-gold.png`, `swk-logo-white.png`, `swk-full-logo-light.png`, `site/swk-logo-horizontal-charcoal.svg`, `web/swk-logo-desktop-dark.svg`, `web/swk-logo-desktop-light.svg`) + fonts (`@fontsource/cormorant-garamond`, `@fontsource-variable/manrope`, `@fontsource-variable/jetbrains-mono` / `public/fonts/`).
- Produces: Static launch folder `public/media/launches/kyomi-by-anax/` with deterministic filenames:
  - Renders: `r01-facade-day.webp` .. `r12-facade-twilight.webp` + `og.jpg` (`1200×630`)
  - Floor plans: `fp-studio-1.webp`, `fp-studio-2.webp`, `fp-1br-1.webp` .. `fp-1br-6.webp`, `fp-2br-1.webp`, `fp-2br-2.webp`, `fp-retail.webp`
  - Collateral: `brochure.pdf`, `payment-plan.pdf`, `presentation.pptx`, `film.mp4`, `reel.mp4`
  - Reusable CLI interface on every builder (`--spec <json> --media <dir> --out <dir>`) so any future project can run the exact same pipeline.

- [ ] **Step 1: Write `tools/offplan-export/kyomi-spec.json` and `extract-kyomi-assets.py`**

Define all verified KYOMI data in `kyomi-spec.json` (12 brochure page indices `[9, 25, 10, 12, 13, 14, 15, 16, 17, 18, 21, 22, 23]` -> 12 curated renders; representative floor plan pages from `KYOMI Floorplans.pdf` for Studio Types 1–2, 1BR Types 1–6, 2BR Types 1–2, and Retail; 30/70 5-milestone schedule; 20 verified drive times; categorized amenities; SWK contact block). Write `extract-kyomi-assets.py` using `pymupdf` + `Pillow` to render clean WebP renders (1600px wide max, q=82, cropping bottom developer disclaimer slivers where clean) and clean WebP floor plans (1400px wide max, q=84, preserving drawings, key plan, and area table), plus a 1200×630 SWK-branded OpenGraph `og.jpg`.

- [ ] **Step 2: Run asset extraction and verify renders + floor plans visually**

Run: `uv run --with pymupdf --with pillow python3 tools/offplan-export/extract-kyomi-assets.py --brochure "$SCRATCH/kyomi/kyomi-brochure.pdf" --floorplans "$SCRATCH/kyomi/kyomi-floorplans.pdf" --spec tools/offplan-export/kyomi-spec.json --out public/media/launches/kyomi-by-anax`
Verify: 12 renders + 11 floor plans + `og.jpg` exist, non-empty, total image weight ≤4 MB; visually inspect `r01-facade-day.webp`, `fp-1br-4.webp`, and `og.jpg` via `view_file`.

- [ ] **Step 3: Implement `build-brochure.py` and `build-payment-plan.py` (HTML + Playwright Chromium print)**

Use official SWK 2026–2027 palette (`#0E1925`, `#0C2645`, `#1273C5`, `#60C6F4`, `#B5A180`, `#F6F4EF`, `#FFFFFF`), embedded local `Cormorant Garamond` / `Manrope` / `JetBrains Mono` fonts, SWK Executive Champagne Gold cover lockup, QR code (`segno`) pointing to `https://os.swk.properties/p/kyomi-by-anax`, and zero ANAX contact strings (`800 ANAX` / `anaxdevelopments.com`). Render `brochure.pdf` (10 pages A4 landscape) and `payment-plan.pdf` (2 pages A4 portrait) via Playwright headless Chromium (`/usr/bin/google-chrome`).

- [ ] **Step 4: Implement `build-deck.py` (`python-pptx`) and `build-video.py` (`Pillow` + `numpy` + `imageio-ffmpeg` / `ffmpeg`)**

- `build-deck.py`: 10-slide 16:9 native editable `.pptx` (cover with SWK Gold lockup, overview & building specs, unit mix & pricing table, 2 floor plan showcase slides, visual 30/70 payment plan chart + AED breakdown table, architectural gallery collage, amenities grid, 20-landmark connectivity table, SWK Properties closing slide with QR code & `RERA ORN 51517 · DET LIC 1511391`).
- `build-video.py`: Generates smooth 25fps H.264 MP4s (`-pix_fmt yuv420p -movflags +faststart`) for both **16:9 Launch Film (`1280×720`, ~30s, target ≤4.5 MB)** and **9:16 Vertical Reel (`720×1280`, ~26s, target ≤3.5 MB)** with SWK Gold intro/outro slates, Ken Burns zoom/pan across KYOMI's renders, kinetic Navy/Champagne title overlays (Warsan Fourth, Studio/1BR/2BR from AED 560K, animated 30/70 payment plan reveal, Q4 2027 handover), and synthesized warm harmonic ambient soundtrack (Python `numpy` sine-pad WAV muxed to AAC).

- [ ] **Step 5: Run all 4 collateral generators and verify output quality & zero-leak compliance**

Run brochure, payment-plan, deck, and video generators into `public/media/launches/kyomi-by-anax/`. Verify:
- `brochure.pdf` (10 pages), `payment-plan.pdf` (2 pages), `presentation.pptx` (10 slides), `film.mp4` (`1280×720`, has video+audio, ≤5 MB), `reel.mp4` (`720×1280`, has video+audio, ≤4 MB).
- Text extraction check across `brochure.pdf`, `payment-plan.pdf`, and `presentation.pptx` confirms `SWK Properties`, `51517`, `+971 55 155 4680`, `info@swkpropertiesuae.com` are present and ZERO occurrences of `800 ANAX`, `2629`, or `sales@anaxdevelopments.com`.
- Render cover pages of `brochure.pdf` and `payment-plan.pdf` + 2 video frames to scratch PNGs and inspect visually with `view_file` to verify world-class typography and zero clipped/overlapping text.

- [ ] **Step 6: Commit**

```bash
git add tools/offplan-export/kyomi-spec.json tools/offplan-export/extract-kyomi-assets.py tools/offplan-export/build-brochure.py tools/offplan-export/build-payment-plan.py tools/offplan-export/build-deck.py tools/offplan-export/build-video.py public/media/launches/kyomi-by-anax/
git commit -m "feat(kyomi): extract KYOMI by ANAX renders/floorplans and build SWK video, brochure, PPTX & payment plan"
```

---

### Task 3: Flagship Showcase Profiles, ANAX Developer Entry & Idempotent KYOMI OS Seeder

**Files:**
- Modify: `src/shared/uae-catalog/developers.ts`
- Create: `src/server/domain/showcase-profiles/kyomi-by-anax.ts`
- Create: `src/server/domain/showcase-profiles/the-arts-district-by-binghatti.ts`
- Create: `src/server/domain/showcase-profiles/index.ts`
- Create: `src/server/domain/showcase-seed.ts`
- Modify: `src/server/startup-data.ts`
- Test: `tests/offplan-showcase-seed.ts`

**Interfaces:**
- Consumes: `ShowcaseUnit`, `ShowcaseAmenityGroup`, `ShowcaseMilestone`, `ShowcaseDestination`, `GoldenVisaBundle` from `src/shared/offplan-showcase.ts`; `q`, `tx` from `src/server/db.ts`.
- Produces:
  - `UAE_DEVELOPER_BY_CODE.get('ANAX')` (`ANAX Developments`)
  - `ShowcaseProfile` type & `getShowcaseProfile(slug: string): ShowcaseProfile | null` + `ALL_SHOWCASE_PROFILES` in `src/server/domain/showcase-profiles/index.ts`
  - `seedShowcaseLaunches(): { added: number; updated: number }` in `src/server/domain/showcase-seed.ts`

- [ ] **Step 1: Write failing test `tests/offplan-showcase-seed.ts`**

Assert:
- `UAE_DEVELOPER_BY_CODE.get('ANAX')?.name === 'ANAX Developments'`.
- After `syncSchema()`, `seedReference()`, `runUaeCatalogMigrationAndSeed()`, `seedTrendingProjects()`, `applyLaunchPages()`, and `seedShowcaseLaunches()`:
  - A `properties` row exists with `lower(title) === 'kyomi residences by anax'`, `is_off_plan === 1`, `status === 'Off-Plan'`, `project_page_url == null` (so it also surfaces in `publicOffPlan()`), `video_url === '/media/launches/kyomi-by-anax/film.mp4'`, `brochure_url === '/media/launches/kyomi-by-anax/brochure.pdf'`, `ppt_url === '/media/launches/kyomi-by-anax/presentation.pptx'`, `payment_plan_pdf_url === '/media/launches/kyomi-by-anax/payment-plan.pdf'`.
  - Calling `seedShowcaseLaunches()` a second time returns `{ added: 0, updated: 0 }` (idempotent).
  - `getShowcaseProfile('kyomi-by-anax')` returns 11 unit entries, 5 milestones summing to `100`, and 20 destinations.
  - `getShowcaseProfile('the-arts-district-by-binghatti')` returns 3 typologies, 4 `dldProof` metrics, and `goldenVisaBundle.enabled === true` (`totalPriceAed: 2_150_000`).

- [ ] **Step 2: Run test to verify it fails**

Run: `npx tsx tests/offplan-showcase-seed.ts`
Expected: FAIL (`Cannot find module '../src/server/domain/showcase-seed'`).

- [ ] **Step 3: Implement `ANAX` developer entry, flagship showcase profiles, and `seedShowcaseLaunches()`**

- Add `ANAX` (`ANAX Developments`, Dubai, Boutique Luxury Developer, founded 2023, Aspin Commercial Tower SZR) to `src/shared/uae-catalog/developers.ts`.
- Create `kyomi-by-anax.ts` and `the-arts-district-by-binghatti.ts` under `src/server/domain/showcase-profiles/` (moving Arts District's existing static arrays cleanly out of `promo.ts` into the profile module and adding `goldenVisaBundle` so `promo.ts` stays concise).
- Create `src/server/domain/showcase-seed.ts` seeding `KYOMI Residences by ANAX` into `properties` linked to `ANAX` developer & `ALWARSAN4` community, using `settings` key `showcase-seed:kyomi-by-anax:v1` for idempotency. Wire `seedShowcaseLaunches()` inside `runStartupDataTasks()` in `src/server/startup-data.ts` under `if (config.offplanLaunches)`.

- [ ] **Step 4: Run seed test and existing launch-pages regression test**

Run: `npx tsx tests/offplan-showcase-seed.ts && npx tsx tests/launch-pages.ts`
Expected: Both PASS (`launch-pages: 202 projects — ok`).

- [ ] **Step 5: Commit**

```bash
git add src/shared/uae-catalog/developers.ts src/server/domain/showcase-profiles/ src/server/domain/showcase-seed.ts src/server/startup-data.ts tests/offplan-showcase-seed.ts
git commit -m "feat(showcase): add ANAX developer, KYOMI & Arts District profiles, and idempotent seeder"
```

---

### Task 4: Universal Off-Plan Resolution, DLD Median Synthesis, Signed Ref & Public Collateral Endpoints

**Files:**
- Modify: `src/shared/brochure-theme.ts` (update `swk_corporate` / `DEFAULT_BROCHURE_THEME` to `#0E1925`, `#1273C5`, `#F6F4EF`, `#0C2645`)
- Modify: `src/server/routes/promo.ts`
- Modify: `src/server/app.ts`
- Test: `tests/offplan-showcase.ts`

**Interfaces:**
- Consumes: `getShowcaseProfile` (`src/server/domain/showcase-profiles`), `buildOffPlanWhatsAppMessage` (`src/shared/whatsapp-offplan-message.ts`), `signShowcaseRef` / `verifyShowcaseRef` (`src/server/lib/showcase-ref.ts`), `TRENDING` (`src/shared/uae-catalog/trending.ts`), `LAUNCH_PAGES` (`src/shared/uae-catalog/launch-pages.ts`), `buildCatalogBrochurePdf` / `buildPaymentPlanPdf` / `buildCatalogDeckPptx` (`src/server/domain/catalog-kit.ts`), `websitePhoto` (`src/server/website.ts`).
- Produces:
  - `GET /api/public/promo/:slug?by=<Staff>&ref=<signed>` -> `PromoShowcasePayload` (backward compatible with existing Arts District fields + full `showcase` object)
  - `GET /api/public/promo/:slug/brochure.pdf` -> `application/pdf`
  - `GET /api/public/promo/:slug/payment-plan.pdf` -> `application/pdf`
  - `GET /api/public/promo/:slug/presentation.pptx` -> `application/vnd.openxmlformats-officedocument.presentationml.presentation`
  - `GET /api/public/promo/:slug/photo/:n` -> `image/webp` (public photo proxy for staff-uploaded off-plan photos)
  - `GET /api/promo/sign-link?slug=<slug>` (authenticated) -> `{ url, path, ref, by, whatsappMessage }`
  - `POST /api/public/promo/:slug/enquiry` -> accepts optional `ref` & `by`, verifies HMAC `ref` before attributing `owner_id`, preserves `promoter_id` precedence.

- [ ] **Step 1: Write comprehensive failing integration test `tests/offplan-showcase.ts`**

Pin every requirement AND Review Focus items #1–#4:
1. `GET /api/public/promo/kyomi-by-anax` returns `200`, 11 units, 5-milestone `30/70` plan, 20 destinations, `showcase.pricingSource === 'developer_launch'`, non-empty `showcase.whatsappMessage` containing `KYOMI RESIDENCES BY ANAX`, and zero leaked developer contacts (`800 ANAX`, `anaxdevelopments.com`).
2. `GET /api/public/promo/kyomi-by-anax/{brochure.pdf,payment-plan.pdf,presentation.pptx}` return `200` with valid PDF (`%PDF`) / ZIP (`PK`) magic bytes and `Content-Disposition: attachment`.
3. `GET /api/public/promo/<trending-slug-without-start-price>` (e.g. `azizi-venice-14`) returns `200` without `promoter_name`, sets `showcase.pricingSource === 'dld_median'`, `showcase.pricingDisclosure === "DLD Registered Median — confirm today's developer price"`, synthesizes `unitCatalog` from `trending.json`, appends `(DLD median guide)` in `whatsappMessage`, and serves valid `brochure.pdf` / `payment-plan.pdf` / `presentation.pptx`.
4. Create a sparse new off-plan property in `properties` (`price: null`, `amenities: ''`, `payment_plan: null`, `description: 'Call 800 ANAX or +971 50 999 8888 or sales@anaxdevelopments.com'`, `brochure_url: '/api/files/99/download'`):
   - `GET /api/public/promo/os-<id>` returns `200`, `pricingSource === 'on_request'`, scrubbed description/message (no `999 8888`, no `sales@anax`), no `NaN`/`AED 0` in `whatsappMessage`.
   - `GET /api/public/promo/os-<id>/brochure.pdf`, `payment-plan.pdf`, `presentation.pptx` return `200` dynamically generated SWK files (NOT raw `/api/files/99/download`!).
5. Signed vs unsigned attribution on `POST /api/public/promo/kyomi-by-anax/enquiry`:
   - Forged `ref=1.000000000000` + `by=Spoofed User`: returns `200`, creates lead with `owner_id == null` (not hijacked!), records advisor note in `leads.message`.
   - Valid `ref = signShowcaseRef(staffUserId)`: returns `200`, assigns `leads.owner_id === staffUserId`.
   - `GET /api/public/promo/kyomi-by-anax?by=Tariq%20Khan`: displays `promoter.name === 'Tariq Khan'` while keeping `promoter.phone === '+971 55 155 4680'` and `promoter.email === 'info@swkpropertiesuae.com'`.
6. `GET /api/public/promo/the-arts-district-by-binghatti` preserves `promoter.name === 'Shabib Siraj'`, `typologies.length === 3`, `dldProof.length === 4`, `showcase.goldenVisaBundle.enabled === true`, and `POST .../enquiry` assigns `promoter_id` + `campaign_id`.
7. `buildPromoOgMeta('kyomi-by-anax', 'https://os.swk.properties')` and `buildPromoOgMeta('os-<id>', 'https://os.swk.properties')` both return valid OG `{ title, description, image, url }`.

- [ ] **Step 2: Run integration test to verify it fails**

Run: `npx tsx tests/offplan-showcase.ts`
Expected: FAIL (`404` on `/api/public/promo/kyomi-by-anax` and collateral routes).

- [ ] **Step 3: Implement universal resolution, DLD median synthesis, signed ref, and public collateral routes**

- Update `src/shared/brochure-theme.ts` `swk_corporate` / `DEFAULT_BROCHURE_THEME` hexes (`#0E1925`, `#1273C5`, `#F6F4EF`, `#0C2645`).
- Refactor `src/server/routes/promo.ts` with:
  - Universal `resolvePromoProjectBySlug(rawSlug, staffBy?)` matching `os-<id>`, showcase profiles, `UAE_PROJECTS_BY_SLUG`, `LAUNCH_PAGES`, `TRENDING`, and normalized active off-plan titles; removing the `promoterName` requirement when `Number(prop.is_off_plan) === 1`.
  - Clean `synthesizeShowcasePayload(...)` merging profile -> child `units` -> `TRENDING` DLD medians + `LAUNCH_PAGES` -> OS base fields, auto-categorizing amenities, synthesizing landmark drive times from community specs / profile, generating `whatsappMessage`, and sanitizing everything through `ourContactOnly()` + toll-free scrub.
  - Public `GET /api/public/promo/:slug/{brochure.pdf,payment-plan.pdf,presentation.pptx,photo/:n}` adhering strictly to Spec §5.1 zero-leak precedence.
  - Authenticated `GET /api/promo/sign-link` returning `{ path, url, ref, by, whatsappMessage }`.
  - Hardened `POST /api/public/promo/:slug/enquiry` verifying `ref` via `verifyShowcaseRef()` without ever overriding `properties.promoter_id` or an existing lead's owner.
- Verify `src/server/app.ts` `/p/:slug` regex accepts `os-\d+` and passes clean OG meta tags.

- [ ] **Step 4: Run integration tests + all existing catalog & leak regression tests**

Run: `npx tsx tests/offplan-showcase.ts && npx tsx tests/uae-projects-catalog.ts && npx tsx tests/launch-pages.ts && npx tsx tests/client-leak.ts`
Expected: All 4 test suites PASS.

- [ ] **Step 5: Commit**

```bash
git add src/shared/brochure-theme.ts src/server/routes/promo.ts src/server/app.ts tests/offplan-showcase.ts
git commit -m "feat(promo): universal off-plan showcase API, DLD median synthesis, signed ref & public PDF/PPTX vault"
```

---

### Task 5: Unified World-Class Mobile-First SWK Deal Room UI (`src/web/components/showcase/*` & `PromoterShowcasePage.tsx`)

**Files:**
- Create: `src/web/components/showcase/showcase.css`
- Create: `src/web/components/showcase/ShowcasePreloader.tsx`
- Create: `src/web/components/showcase/ShowcaseNav.tsx`
- Create: `src/web/components/showcase/ShowcaseHero.tsx`
- Create: `src/web/components/showcase/DldProofCard.tsx`
- Create: `src/web/components/showcase/UnitFinderCard.tsx`
- Create: `src/web/components/showcase/FloorPlanLightbox.tsx`
- Create: `src/web/components/showcase/AmenitiesCard.tsx`
- Create: `src/web/components/showcase/GalleryCard.tsx`
- Create: `src/web/components/showcase/VirtualTourCard.tsx`
- Create: `src/web/components/showcase/FilmsCard.tsx`
- Create: `src/web/components/showcase/PaymentCalculatorCard.tsx`
- Create: `src/web/components/showcase/DownloadsVaultCard.tsx`
- Create: `src/web/components/showcase/LocationCard.tsx`
- Create: `src/web/components/showcase/EoiCard.tsx`
- Create: `src/web/components/showcase/AdvisoryFooterCard.tsx`
- Create: `src/web/components/showcase/FloatingDock.tsx`
- Create: `src/web/components/showcase/ShareBroadcastModal.tsx`
- Modify: `src/web/pages/PromoterShowcasePage.tsx`

**Interfaces:**
- Consumes: `PromoShowcasePayload`, `ShowcaseUnit` from `@shared/offplan-showcase`; `BRAND` from `@/lib/brand`; `get`, `post` from `../lib/api`; `motion` / `AnimatePresence` from `motion/react`; `@fontsource/cormorant-garamond`, `@fontsource-variable/geist`, `@fontsource-variable/jetbrains-mono`.
- Produces: Unified mobile-first SWK Properties deal room rendered at `/p/:slug` (passing `?by=` & `?ref=` through to `GET /api/public/promo/:slug` and `POST /api/public/promo/:slug/enquiry`).

- [ ] **Step 1: Build styling foundation `showcase.css` + Preloader + Sticky Nav + Hero**

Import SWK fonts (`Cormorant Garamond`, `Geist Variable`, `JetBrains Mono Variable`), define CSS custom properties strictly matching SWK 2026–2027 tokens (`#F6F4EF` canvas, `#FFFFFF` cards, `#0E1925` Deep Navy, `#0C2645` Royal Navy, `#1273C5` Cerulean, `#60C6F4` Luminous Sky, `#B5A180` Champagne Rule), `500px` centered single-column app frame with subtle desktop emblem backdrop, tactile `scale(0.97)` button feedback, and `prefers-reduced-motion` guards. Build `ShowcasePreloader`, `ShowcaseNav` (IntersectionObserver active pill tracking + Share trigger), and `ShowcaseHero` (animated count-up KPIs + SWK Full-Color lockup + dual CTAs).

- [ ] **Step 2: Build Unit Discovery, Zoomable Floor Plan Lightbox, Optional DLD Proof, Amenities & Gallery**

- `DldProofCard`: Renders 2×2 Deep Navy & Warm Stone verified DLD metrics when `dldProof.length > 0`.
- `UnitFinderCard` & `FloorPlanLightbox`: Segmented View & Bedroom filters (auto-hiding filters with ≤1 option), 12-bucket interactive Price Distribution Histogram + dual-handle range slider (shown when ≥2 priced items exist) with live `Avg. price`, explicit DLD Registered Median disclosure badge when `pricingSource === 'dld_median'`, sort toggle, rich unit cards with multi-plan dark zoom lightbox & unit-specific WhatsApp button.
- `AmenitiesCard`: Category tabs + representative render banner + expandable inline search + clickable saved-favorites pills spawning `"N saved · Ask about these on WhatsApp"`.
- `GalleryCard`: Featured render (`01 / N`) + thumbnail rail + full-screen dark zoom/swipe lightbox.

- [ ] **Step 3: Build Films (+ Story Reel Fallback), Optional 3D Tour, Payment Calculator (+ Golden Visa Toggle) & Downloads Vault**

- `VirtualTourCard`: Renders safe iframe/3D tour embed when `project.tourUrl` exists.
- `FilmsCard`: Segmented switcher `Launch Film (16:9)` vs `Vertical Reel (9:16)` with mute toggle; when `launchUrl` & `reelUrl` are null, plays a smooth CSS Ken Burns **SWK Cinematic Story Reel** over the project's renders with play/pause & caption badges.
- `PaymentCalculatorCard`: Split headline, proportional animated bar, `Estimate for` unit `<select>` + custom price slider, live `JetBrains Mono` AED milestones + `4% DLD Fee` + Total, optional `GoldenVisaToggle` when `showcase.goldenVisaBundle?.enabled` is true, plus `Download Payment Plan PDF` & `Confirm Dates on WhatsApp`.
- `DownloadsVaultCard`: Deep Navy `#0E1925` & Champagne `#B5A180` card with SWK Gold badge, direct download links for Brochure PDF, Editable PPTX, Payment Plan PDF, Launch Film, and Vertical Reel, plus `Copy WhatsApp Share Pack` button opening `ShareBroadcastModal`.

- [ ] **Step 4: Build Location, EOI + Inline CRM Drawer, Advisory Footer, Floating Dock & Compose `PromoterShowcasePage.tsx`**

- `LocationCard`: Nearest / Category / A–Z toggle, proportional Cerulean drive-time bars, highlight pills, Google Maps button.
- `EoiCard`: Deep Navy card with Champagne/Cerulean glow, EOI tiers, `Submit My EOI on WhatsApp`, `Call SWK Properties`, and expandable inline callback/EOI form posting `{ name, phone, email, unit_type, budget, message, consent, ref, by }` to `/api/public/promo/:slug/enquiry`.
- `AdvisoryFooterCard`: SWK Full-Color lockup, Advisor card, Mortgage Desk CTA, `RERA ORN 51517 · DET LIC 1511391`, headquarters address, and concise disclaimer.
- `FloatingDock`: Fixed bottom dark pill (`From AED ...` + `Pack` + `Enquire`).
- Wire all components cleanly into `src/web/pages/PromoterShowcasePage.tsx` reading `by` & `ref` from `useSearchParams()`.

- [ ] **Step 5: Verify TypeScript compilation and Vite production bundle**

Run: `npm run typecheck && npm run build:web`
Expected: PASS with zero TypeScript errors and clean Vite output.

- [ ] **Step 6: Commit**

```bash
git add src/web/components/showcase/ src/web/pages/PromoterShowcasePage.tsx
git commit -m "feat(ui): build unified mobile-first SWK 2026-2027 off-plan deal room at /p/:slug"
```

---

### Task 6: SWK OS WhatsApp Broadcast Sharing Integration (`OffPlanPage.tsx` & `ShareWithClient.tsx`)

**Files:**
- Modify: `src/web/pages/swk/OffPlanPage.tsx`
- Modify: `src/web/components/ShareWithClient.tsx`

**Interfaces:**
- Consumes: `buildOffPlanWhatsAppMessage` (`@shared/whatsapp-offplan-message`), `showcasePath` / `normalizeShowcaseSlug` (`@shared/offplan-showcase`), `GET /api/promo/sign-link` (`src/server/routes/promo.ts`).
- Produces: Upgraded one-tap Premium Showcase + formatted WhatsApp Broadcast actions on every off-plan project in SWK OS, keeping `projects.swk.properties` intact alongside it.

- [ ] **Step 1: Upgrade `OffPlanPage.tsx` "Client page" panel**

In `src/web/pages/swk/OffPlanPage.tsx`, fetch signed link params from `/api/promo/sign-link?slug=<slug>` (gracefully falling back to client-side `showcasePath(slug, { by: me })` while loading), and render:
- Primary CTA row: **Open Premium Showcase** (`/p/:slug?by=...&ref=...`), **Copy WhatsApp Broadcast** (copies formatted emoji message via `buildOffPlanWhatsAppMessage`), **Send on WhatsApp** (`https://wa.me/?text=...`), **Copy Showcase Link**, and secondary **projects.swk.properties** link (preserving existing `pageUrl`).
- Expandable **Preview & Edit Broadcast** drawer showing the live formatted emoji message with quick toggles (`Include phone number`, `Include my advisor name`) and a live textarea.

- [ ] **Step 2: Upgrade `ShareWithClient.tsx` for off-plan properties**

When sharing a single property in `ShareWithClient.tsx`, add a clean toggle/button `"Use Off-Plan WhatsApp Broadcast"` that loads the project's `/api/promo/sign-link` formatted broadcast message into `customMsg` so advisors get the same consistent high-converting copy from any entity detail view too.

- [ ] **Step 3: Verify TypeScript compilation and full build**

Run: `npm run typecheck && npm run build`
Expected: PASS cleanly.

- [ ] **Step 4: Commit**

```bash
git add src/web/pages/swk/OffPlanPage.tsx src/web/components/ShareWithClient.tsx
git commit -m "feat(os): wire Premium Showcase links & 1-tap WhatsApp broadcast sharing into OffPlanPage and ShareWithClient"
```

---

### Task 7: Reusable Standalone Static Microsite Exporter (`tools/offplan-export/build-standalone.mjs`)

**Files:**
- Create: `tools/offplan-export/build-standalone.mjs`
- Create: `tools/offplan-export/README.md`
- Test: `tests/offplan-standalone-export.ts`

**Interfaces:**
- Consumes: `tools/offplan-export/kyomi-spec.json` (or any compatible project JSON / live `/api/public/promo/:slug` payload), `public/media/launches/<slug>/*`, `public/brand/*`, `buildOffPlanWhatsAppMessage`.
- Produces: Self-contained static folder `exports/<slug>/` containing:
  - `index.html` (complete zero-dependency interactive mobile-first SWK Properties 2026–2027 deal room with inline CSS/JS, preloader, sticky pill nav, interactive Unit Finder with view/bedroom filters & price histogram, zoomable Floor Plan lightbox, categorized Amenities with inline search & save-to-WhatsApp favorites, Gallery lightbox, Dual Film/Reel switcher, interactive Payment Plan + 4% DLD calculator, SWK Executive Downloads Vault pointing to local `./assets/...`, Destinations bars, Dark EOI card, SWK Advisory & Mortgage card, Floating Dock, and Copy WhatsApp Share modal)
  - `assets/brochure.pdf`, `assets/presentation.pptx`, `assets/payment-plan.pdf`, `assets/film.mp4`, `assets/reel.mp4`, `assets/images/*`, `assets/floorplans/*`, `assets/brand/*`
  - `whatsapp-message.txt` (ready-to-paste broadcast copy with customizable `--url` base flag)
  - `_headers` & `netlify.toml` (proper caching & MIME rules for Netlify/Cloudflare Pages)

- [ ] **Step 1: Write failing test `tests/offplan-standalone-export.ts`**

Run `build-standalone.mjs --spec tools/offplan-export/kyomi-spec.json --media public/media/launches/kyomi-by-anax --out <tmpDir> --url https://kyomi-by-anax.netlify.app` and assert:
- `index.html`, `whatsapp-message.txt`, `_headers`, `netlify.toml`, `assets/brochure.pdf`, `assets/payment-plan.pdf`, `assets/presentation.pptx`, `assets/film.mp4`, `assets/reel.mp4`, all 12 renders, and all 11 floor plans exist in `<tmpDir>`.
- Every relative `src="./assets/..."` and `href="./assets/..."` referenced in `index.html` resolves to a real non-empty file on disk.
- Neither `index.html` nor `whatsapp-message.txt` contains `800 ANAX`, `sales@anaxdevelopments.com`, or unauthorized phone numbers.
- `whatsapp-message.txt` contains `KYOMI RESIDENCES BY ANAX`, `https://kyomi-by-anax.netlify.app`, `SWK PROPERTIES`, and `info@swkpropertiesuae.com`.

- [ ] **Step 2: Run test to verify it fails**

Run: `npx tsx tests/offplan-standalone-export.ts`
Expected: FAIL (`build-standalone.mjs` does not exist).

- [ ] **Step 3: Implement `tools/offplan-export/build-standalone.mjs` and `tools/offplan-export/README.md`**

Build the standalone static compiler so `index.html` faithfully reproduces every interactive card and SWK 2026–2027 visual token of the `/p/:slug` deal room using clean vanilla ES modules + embedded JSON payload (zero external framework CDN dependencies, works even offline/local preview and on Netlify/Cloudflare Pages). Run it to produce `exports/kyomi-by-anax/` (gitignored).

- [ ] **Step 4: Run test to verify it passes**

Run: `npx tsx tests/offplan-standalone-export.ts`
Expected: PASS (`offplan-standalone-export: ok`).

- [ ] **Step 5: Commit**

```bash
git add tools/offplan-export/build-standalone.mjs tools/offplan-export/README.md tests/offplan-standalone-export.ts
git commit -m "feat(export): add reusable Netlify/Cloudflare standalone off-plan microsite exporter"
```

---

### Task 8: End-to-End Verification, Browser Visual QA & Regression Suite

**Files:**
- Modify: `tests/run-all.sh` (add `tests/offplan-showcase-unit.ts`, `tests/offplan-showcase.ts`, `tests/offplan-standalone-export.ts` if appropriate for CI coverage)
- Verify only (plus any fixes discovered during QA)

- [ ] **Step 1: Run full automated test & typecheck suite**

Run:
```bash
npm run typecheck
npm run build
npx tsx tests/offplan-showcase-unit.ts
npx tsx tests/offplan-showcase-seed.ts
npx tsx tests/offplan-showcase.ts
npx tsx tests/offplan-standalone-export.ts
npx tsx tests/uae-projects-catalog.ts
npx tsx tests/launch-pages.ts
npx tsx tests/client-leak.ts
```
Expected: Every single suite exits `0`.

- [ ] **Step 2: Run live Playwright mobile (`390×844`) & desktop (`1280×900`) visual & interaction QA**

Start SWK OS locally against a temporary data dir (using `run_command` or Playwright script) and verify across:
1. `/p/kyomi-by-anax` (mobile `390×844` + desktop `1280×900`)
2. `/p/the-arts-district-by-binghatti` (confirm DLD Proof, Golden Visa toggle, and 3D Tour cards render cleanly)
3. A DLD-median seeded project (e.g. `/p/azizi-venice-14`, confirming `"DLD Registered Median — confirm today's developer price"` disclosure and active Unit Finder)
4. Standalone `exports/kyomi-by-anax/index.html` served over HTTP

Assert on all 4 pages:
- Zero console errors, zero uncaught page errors, zero 4xx/5xx asset requests.
- `document.documentElement.scrollWidth <= window.innerWidth` on `390×844` (zero sideways scroll).
- Every `<img>` loads (`complete && naturalWidth > 0`).
- Interactive checks: clicking `1 BR` filter updates unit count; clicking `Floor Plan` opens dark lightbox and closes cleanly; tapping an amenity pill updates saved counter and WhatsApp URL; switching unit in Payment Plan calculator recalculates AED totals; clicking `Downloads` links returns `200`.
- Capture screenshots to scratch and visually inspect them with `view_file` to confirm world-class visual craft, typography, contrast, and SWK logo integrity.

- [ ] **Step 3: Copy standalone KYOMI preview artifact & commit any QA fixes**

Generate `exports/kyomi-by-anax/` cleanly and copy a standalone preview entry/zip summary to artifacts if helpful, commit any QA fixes + `tests/run-all.sh` update, and verify `git status` is clean.
