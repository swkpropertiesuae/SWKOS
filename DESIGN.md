---
name: SWK OS
description: SWK Properties LLC Corporate Executive operating system — unified brand assets across github.com/swkpropertiesuae (3D sculpted ribbon SWK emblem, pure vector monochrome emblems, Al Saqr Business Tower HQ photography) paired with a restrained corporate palette (Warm Limestone #F5F4F0, Crisp White #FFFFFF, Executive Charcoal-Navy #111824/#121C2B, Restrained Brand Navy #1E3A5F, Warm Brushed Bronze #9A7B4F/#C8A870, UAE Emerald #166534, Deep Crimson #9F1239) and 21st.dev interactive forms.
colors:
  obsidian: "#0E1116"
  charcoal-navy: "#111824"
  executive-navy: "#121C2B"
  brand-navy: "#1E3A5F"
  bronze: "#9A7B4F"
  champagne-bronze: "#C8A870"
  canvas: "#F5F4F0"
  surface: "#FFFFFF"
  soft: "#F7F6F2"
  hover: "#EEECE6"
  ink: "#111824"
  body: "#374151"
  muted: "#6B7280"
  line: "#E4E1D8"
  line-strong: "#D4D1C9"
  emerald: "#166534"
  crimson: "#9F1239"
typography:
  sans: "Switzer, Noto Sans Arabic, system-ui, -apple-system, sans-serif"
  mono: "JetBrains Mono Variable, ui-monospace, SFMono-Regular, Menlo, monospace"
  rtl: "Noto Sans Arabic"
rounded:
  surface: "14px"
  control: "9px"
  badge: "6px"
---
# Design System: SWK OS (Corporate Executive Edition)

## Architectural Direction
SWK OS pairs **high-density enterprise operational ergonomics** (scannable tables, structured collapsible left navigation, crisp 56px top bar, level architectural cards) with **SWK Properties LLC's authentic Dubai headquarters aesthetic** from `swkpropertiesuae.com` (25th Floor, Al Saqr Business Tower, Sheikh Zayed Road):
- **Reduced Blue Discipline**: Replaces icy baby-blue frosted-glass washes (`#F3F7FB`, `#EAF3FB`, `#72BFE8`) with **Warm Limestone (`#F5F4F0`)**, **Crisp Pure White (`#FFFFFF`)**, **Executive Charcoal-Navy (`#111824` / `#121C2B`)**, and **Warm Brushed Bronze (`#9A7B4F` / `#C8A870`)**. Restrained Brand Navy (`#1E3A5F`) is reserved strictly for subtle accents and official corporate letterheads.
- **True Graphite Dark Mode**: `#0E1116` canvas, `#151921` card surfaces, `#1C222D` elevated chrome, `#272E3A` hairline borders, `#F4F3EF` primary ink, and `#C8A870` champagne-bronze active highlights.
- **Crisp Corporate Geometry**: `14px` elevated cards, `9px` inputs and buttons, `6px` status chips — replacing overly playful `24px–30px` bubbles and full-pill inputs.

## Official Brand Asset Registry (`src/web/lib/brand.ts` & `public/brand/`)
Synced directly from `github.com/swkpropertiesuae/swkpropertiesuae.com`:
- **Tightly Cropped Lockups**: `public/brand/web/swk-logo-compact-light.webp`, `swk-logo-compact-dark.webp`, `swk-icon-compact-light.webp`, `swk-icon-compact-dark.webp`.
- **Pure Vector Monochrome Emblems**: `public/brand/mono/swk-icon-mono-navy.svg` & `swk-icon-mono-white.svg` (1.7 KB vector watermarks and executive badges).
- **Al Saqr HQ Architectural Photography**: `public/brand/hq/` (`al-saqr-boardroom.webp`, `al-saqr-suite.webp`, `contact-reception.webp`, `architectural-atrium.webp`, `management-lobby.webp`, `legal-pavilion.webp`, `dubai-skyline-twilight.webp`).
- **Official Corporate Letterhead**: Preserved verbatim in `public/brand/letterhead/` for print invoices, PDFs, Studio templates, and official DLD/RERA documents (print-immune from Customise UI).

## 21st.dev Active Forms & Interactive Components (`src/web/components/ui/CorporatePrimitives21.tsx`)
All motion respects `prefers-reduced-motion` (`MotionConfig reducedMotion="user"` and CSS reduced-motion guards):
- **`SpotlightSurface` & `BorderBeam`**: Subtle pointer-tracking warm bronze surface sheen and hairline metallic perimeter trace on auth and key form cards.
- **`AnimatedTabRail`**: Spring `layoutId` corporate tab switcher (`Login` showcase & auth modes).
- **`InteractiveField`**: Focus-reactive icon transitions, spring bottom highlight beam, live validation checkmarks, Caps Lock indicator pills, and error shake feedback.
- **`PasswordStrengthMeter`**: Real-time 4-segment gauge and requirement checklist (`AcceptInvite`, `ProfilePage`).
- **`FormProgressStrip`**: Live required-field readiness bar, unsaved-edits indicator, and clickable section jump pills powering all 30+ entity forms in `EntityForm.tsx`.
- **`ArchitecturalShowcase`**: Smooth crossfade gallery cycling through Al Saqr Business Tower HQ photography on `Login`.
