---
name: SWK OS
description: SWK Properties LLC operating system — 2026 corporate identity (Midnight Navy #101823, Brand Blue #235576, Steel #295673) with the Corbel interface language and the official corporate letterhead on every document.
colors:
  navy: "#101823"
  brand-blue: "#235576"
  steel: "#295673"
  petrol: "#101823"
  petrol-hover: "#163a45"
  canvas: "#f5f6f8"
  surface: "#ffffff"
  soft: "#f8f9fb"
  hover: "#f1f5f9"
  ink: "#0f2a33"
  body: "#334155"
  muted: "#64748b"
  line: "#e2e6ec"
  line-strong: "#cbd5e1"
  brass: "#9a7228"
  gold-dark: "#d4a752"
  emerald: "#166534"
  crimson: "#9f1239"
  slate-blue: "#1e4e68"
typography:
  sans: "Switzer, Noto Sans Arabic, system-ui, -apple-system, sans-serif"
  mono: "JetBrains Mono Variable, ui-monospace, SFMono-Regular, Menlo, monospace"
  rtl: "Noto Sans Arabic"
rounded:
  surface: "10px"
  control: "7px"
  badge: "5px"
---
# Design System: SWK OS (Institutional Enterprise Edition)

## Architectural Direction
SWK OS pairs **Odoo 18 / Zoho One operational ergonomics** (dense, scannable tables, structured collapsible left navigation, crisp 56px top bar, flat hairline containers, zero visual gimmicks) with **SWK Properties LLC's authentic Dubai corporate brand** (Deep Petrol `#0F2A33`, restrained Burnished Brass `#9A7228`, UAE Emerald `#166534`, Deep Crimson `#9F1239`, and self-hosted `Switzer` + `JetBrains Mono` typography).

## Strict Anti-Slop Guarantees
- **Zero generic AI colors**: No neon mint (`#51fec0`), neon lime (`#c5e86c`), cyan/violet/purple/fuchsia/pink SaaS gradients, or unrequested rainbow bars.
- **Zero fake gloss or GPU blur**: No WebGL background shaders, no `backdrop-blur-2xl` frosted panels, no specular piano-black card shine, no animated hover-shimmer button sweeps, and no mouse-tracking spotlight gimmicks.
- **Zero UI-chrome emojis**: Uniform `lucide-react` stroke icons across all navigation, tables, alerts, buttons, and status badges.
- **Strict typography discipline**: 2 fonts (`Switzer` + `JetBrains Mono`) plus `Noto Sans Arabic` for RTL — zero redundant display font bloat.

## Core Tokens (`src/web/styles/tokens.css`)
- **Light Mode**: `#F5F6F8` recessed canvas, `#FFFFFF` cards/tables/modals, `#F8F9FB` sidebar & table headers, `1px solid #E2E6EC` hairline dividers, `#0F2A33` primary petrol, `#9A7228` brass accents.
- **Dark Mode**: `#111519` graphite-slate canvas, `#171C22` card surfaces, `#1D242C` elevated bars, `#28313B` crisp hairline borders, `#F1F5F9` primary ink, `#D4A752` warm brass focus & active highlights.
- **Data Tables & KPIs**: Compact 38–42px table rows, sticky 11px uppercase headers, right-aligned `tabular-nums` currency columns, and clean white hairline KPI tiles with subtle `2px` top semantic accent rules.


## 2026 identity & documents
- Brand kit: `public/brand/swk2/` (installed by `tools/brand/install-brand-v2.py`); constants in `src/web/lib/brand.ts`.
- Colours: Midnight Navy `#101823`, Brand Blue `#235576`, Steel `#295673`, White. Old petrol/brass values were re-pointed by `tools/brand/recolor-v2.py`.
- Every document (print, server PDF, e-mailed PDF, Studio templates, Word export, invoice designer, warning letters) uses the corporate letterhead from `SWK_Properties_Corporate_Letterhead.docx`: navy/blue top band, horizontal logo + company block, blue→grey rule, emblem watermark, diamond rule, Headquarters / Direct contact / Regulatory footer, bottom band.
- Before a document is printed, downloaded or e-mailed, the print page offers a review: show/hide parts, hide any block, edit any text. Stored per record (`document_reviews`), so the PDF and the e-mail use the reviewed version.
