---
name: SWK OS
description: Sky blue pages, white cards, soft navy buttons. Everything readable, plain words, few things on a screen.
colors:
  page: "#F0F7FC"
  card: "#FFFFFF"
  soft: "#E6F3FB"
  header: "#BFE4F9"
  active: "#C9E9FB"
  button: "#35658F"
  button-strong: "#2F5F8F"
  link: "#096CA3"
  ink: "#122535"
  body: "#1F2D38"
  muted: "#445461"
  line: "#D4E4EE"
  success: "#047857"
  warning: "#A36207"
  danger: "#B92B27"
typography:
  sans: "Switzer, Noto Sans Arabic, system-ui, sans-serif"
  rtl: "Noto Sans Arabic"
---
# Design of SWK OS (web and apps)

## The rules

1. **Sky blue is the look.** Pages, headers, the active tab and chosen chips are light sky blue with dark text.
2. **Buttons and icon boxes are soft navy** (`#35658F`, `#2F5F8F`) with white text and icons. Never near-black, never bright blue.
3. **Everything can be read.** Text has a contrast of at least 4.5:1 (3:1 for large text) in the light and the dark theme. Check a new page in both before it is merged.
4. **Few things on one screen.** The first screen shows what a person needs today. The rest is one press away under All apps.
5. **Plain words.** Use the words a Dubai property office uses: "Tenancy contracts & Ejari", "Rent payment dates", "Listing agreements (Form A)". No computer words, no slogans above titles.
6. **Green, amber and red keep their meaning**: done, needs attention, problem. Do not use them as decoration.
7. **Dates are DD/MM/YYYY** on screens and in exports. Amounts are in AED.

Colours live in one place: `src/web/styles/tokens.css` (dark theme in `dark.css`) for the web, `mobile-native/src/theme/index.ts` and `mobile-inside/src/lib/theme.ts` for the apps. Do not write colour codes into pages.

## The phone app

- Sky blue header with the greeting, the bell and the photo; search under it.
- A row of round quick buttons, then white cards on the sky page.
- Five tabs at the bottom; the chosen one is sky blue with dark text. **More** shows the same menu as the web, drawn from the server, so a new screen appears in both.
- One look, the light one.

## Notices

A new notice opens as a box in the middle of the screen, on the web and in the app, with one clear button. Several notices come one after another. The bell keeps them all.

## Business cards, posts and company files

Made on the server in one company style from one set of drawings, so the web, the app and the printed copy are the same:

- business card (front and back), profile picture, e-mail signature, property post, logos
- white or navy ground, the logo with clear space around it, one thin line, name and numbers in one column, no effects
- open to everybody under **Business cards & company files** (`/digital-card`)

Code: `src/server/domain/brand-kit.ts` and `src/server/routes/brand-kit.ts`. Test: `tests/brand-kit.ts`.

The logo, the letterhead and printed papers keep their own navy artwork (`public/brand/`, `src/web/lib/brand.ts`). They do not change with the look of the screens. Never stretch, recolour or put effects on the logo.

## Button guide

Turn on **Guide: explain every button** in the menu under your name (on the phone app: the guide button at the top). Then click any button: a box explains what it is for, when to use it, what happens after you press it, and what can go wrong. The texts are in `src/shared/button-guide.ts`. A new page needs its text there; `tests/button-guide.ts` fails without it.

## Movement

Short and quiet. All movement stops when the phone or computer asks for less motion.
