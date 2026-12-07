#!/usr/bin/env node
/**
 * Install SWK_Properties_Corporate_Web_App_Brand_Kit into SWK OS (Web, Server/PDF/DOCX, PWA,
 * Native Expo Mobile App, and Legacy Capacitor Mobile App).
 *
 * Usage:
 *   node tools/brand/install-brand-kit-v2.mjs /path/to/extracted/brand-kit
 *
 * Design goals:
 * - Zero trace of the old logo anywhere in public/, mobile-native/assets/, or mobile/.
 * - Infinite-clarity vector SVGs + full-resolution lossless PNGs (2205x1176, 1024x1024, 1200x1200).
 * - True 8K (7680px) RGBA vector rasterizations for 8K transparent brand exports.
 */
import fs from 'node:fs'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { createCanvas, loadImage } from '@napi-rs/canvas'

const KIT = process.argv[2]
if (!KIT || !fs.existsSync(KIT)) {
  console.error('Usage: node tools/brand/install-brand-kit-v2.mjs <extracted-brand-kit-dir>')
  process.exit(1)
}

const ROOT = path.resolve(import.meta.dirname, '../..')
const PUB = path.join(ROOT, 'public')
const NAVY_HEX = '#0B1E2E'

const kitPath = (...segs) => path.join(KIT, ...segs)
const pubPath = (...segs) => path.join(PUB, ...segs)
const ensureDir = (p) => fs.mkdirSync(path.dirname(p), { recursive: true })

function copyFile(src, dest) {
  ensureDir(dest)
  fs.copyFileSync(src, dest)
}

function writePng(canvas, dest) {
  ensureDir(dest)
  fs.writeFileSync(dest, canvas.toBuffer('image/png'))
}

/** Scale an SVG's root width/height attributes so @napi-rs/canvas rasterizes vectors natively at target resolution. */
async function loadSvgAtWidth(svgFile, targetWidth) {
  let svg = fs.readFileSync(svgFile, 'utf8')
  const vb = svg.match(/viewBox="0 0 ([\d.]+) ([\d.]+)"/)
  if (!vb) throw new Error(`Missing viewBox in ${svgFile}`)
  const vw = parseFloat(vb[1])
  const vh = parseFloat(vb[2])
  const targetHeight = Math.max(1, Math.round((targetWidth * vh) / vw))
  svg = svg
    .replace(/\bwidth="[^"]+"/, `width="${targetWidth}"`)
    .replace(/\bheight="[^"]+"/, `height="${targetHeight}"`)
  return await loadImage(Buffer.from(svg, 'utf8'))
}

/** Fit an image centered inside a W x H transparent canvas with optional padding fraction. */
function fitContain(img, w, h, padFrac = 0) {
  const canvas = createCanvas(w, h)
  const ctx = canvas.getContext('2d')
  const availW = w * (1 - padFrac * 2)
  const availH = h * (1 - padFrac * 2)
  const scale = Math.min(availW / img.width, availH / img.height)
  const dw = Math.max(1, Math.round(img.width * scale))
  const dh = Math.max(1, Math.round(img.height * scale))
  const dx = Math.round((w - dw) / 2)
  const dy = Math.round((h - dh) / 2)
  ctx.drawImage(img, dx, dy, dw, dh)
  return canvas
}

/** Rounded-corner square icon on official Midnight Navy (#0B1E2E). */
function roundedSquare(img, size, radiusFrac = 0.22) {
  const canvas = createCanvas(size, size)
  const ctx = canvas.getContext('2d')
  const r = Math.round(size * radiusFrac)
  ctx.beginPath()
  ctx.roundRect(0, 0, size, size, r)
  ctx.closePath()
  ctx.clip()
  ctx.drawImage(img, 0, 0, size, size)
  return canvas
}

/** Single-color tinted version preserving alpha channel (for monochrome white/ink variants). */
function tintAlpha(img, colorHex, w = img.width, h = img.height) {
  const canvas = createCanvas(w, h)
  const ctx = canvas.getContext('2d')
  ctx.drawImage(img, 0, 0, w, h)
  ctx.globalCompositeOperation = 'source-in'
  ctx.fillStyle = colorHex
  ctx.fillRect(0, 0, w, h)
  ctx.globalCompositeOperation = 'source-over'
  return canvas
}

/** Faint centered watermark preserving target alpha (0..1). */
function makeWatermark(img, w, h, alpha = 0.08, padFrac = 0.04) {
  const canvas = createCanvas(w, h)
  const ctx = canvas.getContext('2d')
  ctx.globalAlpha = alpha
  const fitted = fitContain(img, w, h, padFrac)
  ctx.drawImage(fitted, 0, 0)
  return canvas
}

/** Convert PNG to lossless/quality-100 WebP using Python Pillow (installed in VM). */
function pngToWebp(pngFile, webpFile) {
  ensureDir(webpFile)
  execFileSync('python3', [
    '-c',
    `from PIL import Image; im = Image.open(${JSON.stringify(pngFile)}).convert('RGBA'); im.save(${JSON.stringify(webpFile)}, 'WEBP', lossless=True, quality=100, method=6)`,
  ])
}

async function main() {
  console.log('Installing SWK Properties Corporate Web & App Brand Kit from:', KIT)

  // Load pristine source PNGs from kit
  const desktopLightPng = kitPath('01_desktop_website/swk-logo-desktop-light-full.png')
  const desktopDarkPng = kitPath('01_desktop_website/swk-logo-desktop-dark-full.png')
  const desktopLightSvg = kitPath('01_desktop_website/swk-logo-desktop-light.svg')
  const desktopDarkSvg = kitPath('01_desktop_website/swk-logo-desktop-dark.svg')
  const mobileLightSvg = kitPath('02_mobile_website/swk-logo-mobile-light.svg')
  const mobileDarkSvg = kitPath('02_mobile_website/swk-logo-mobile-dark.svg')
  const stackedLightPng = kitPath('02_mobile_website/swk-logo-stacked-light-1024.png')
  const stackedDarkPng = kitPath('02_mobile_website/swk-logo-stacked-dark-1024.png')
  const iconLightSvg = kitPath('03_standalone_icons/swk-icon-light.svg')
  const iconDarkSvg = kitPath('03_standalone_icons/swk-icon-dark.svg')
  const iconMonoBlackSvg = kitPath('03_standalone_icons/swk-icon-monochrome-black.svg')
  const iconMonoWhiteSvg = kitPath('03_standalone_icons/swk-icon-monochrome-white.svg')
  const iconLight1024 = kitPath('03_standalone_icons/swk-icon-light-transparent-1024.png')
  const iconDark1024 = kitPath('03_standalone_icons/swk-icon-dark-transparent-1024.png')
  const appIconDark1024 = kitPath('05_app_icons_ios_android_pwa/ios-app-store-1024x1024-dark.png')
  const appSplashDark1200 = kitPath('05_app_icons_ios_android_pwa/app-splash-logo-1200x1200-dark.png')
  const ogDarkJpg = kitPath('06_social_og_and_bayut_watermarks/og-image-1200x630-dark.jpg')
  const bayut100 = kitPath('06_social_og_and_bayut_watermarks/bayut-watermark-dual-contrast-100pct.png')
  const bayut70 = kitPath('06_social_og_and_bayut_watermarks/bayut-watermark-dual-contrast-70pct.png')
  const bayutPill = kitPath('06_social_og_and_bayut_watermarks/bayut-watermark-obsidian-pill.png')

  const [imgDesktopLight, imgDesktopDark, imgIconLight, imgIconDark, imgAppDark, imgStackedDark, imgStackedLight] =
    await Promise.all([
      loadImage(desktopLightPng),
      loadImage(desktopDarkPng),
      loadImage(iconLight1024),
      loadImage(iconDark1024),
      loadImage(appIconDark1024),
      loadImage(stackedDarkPng),
      loadImage(stackedLightPng),
    ])

  // ------------------------------------------------------------------ 1. Canonical Web Brand Files (public/brand/web)
  copyFile(desktopLightPng, pubPath('brand/web/swk-logo-desktop-light.png'))
  copyFile(desktopDarkPng, pubPath('brand/web/swk-logo-desktop-dark.png'))
  copyFile(desktopLightSvg, pubPath('brand/web/swk-logo-desktop-light.svg'))
  copyFile(desktopDarkSvg, pubPath('brand/web/swk-logo-desktop-dark.svg'))
  copyFile(mobileLightSvg, pubPath('brand/web/swk-logo-mobile-light.svg'))
  copyFile(mobileDarkSvg, pubPath('brand/web/swk-logo-mobile-dark.svg'))
  copyFile(iconLightSvg, pubPath('brand/web/swk-icon-light.svg'))
  copyFile(iconDarkSvg, pubPath('brand/web/swk-icon-dark.svg'))
  copyFile(iconLight1024, pubPath('brand/web/swk-icon.png'))
  copyFile(iconDark1024, pubPath('brand/web/swk-icon-dark.png'))
  copyFile(stackedLightPng, pubPath('brand/web/swk-logo-stacked-light.png'))
  copyFile(stackedDarkPng, pubPath('brand/web/swk-logo-stacked-dark.png'))
  copyFile(desktopLightPng, pubPath('brand/web/swk-wordmark-light.png'))
  copyFile(desktopDarkPng, pubPath('brand/web/swk-wordmark-dark.png'))
  copyFile(bayut100, pubPath('brand/web/swk-watermark-dual-100.png'))
  copyFile(bayut70, pubPath('brand/web/swk-watermark-dual-70.png'))
  copyFile(bayutPill, pubPath('brand/web/swk-watermark-pill.png'))

  // High-res lossless WebP versions for all legacy public/brand/web/*.webp paths
  const imgMobileLight2x = await loadSvgAtWidth(mobileLightSvg, 2048)
  const imgMobileDark2x = await loadSvgAtWidth(mobileDarkSvg, 2048)
  const tmpMobileLightPng = '/tmp/swk-mobile-light-2048.png'
  const tmpMobileDarkPng = '/tmp/swk-mobile-dark-2048.png'
  writePng(fitContain(imgMobileLight2x, imgMobileLight2x.width, imgMobileLight2x.height, 0), tmpMobileLightPng)
  writePng(fitContain(imgMobileDark2x, imgMobileDark2x.width, imgMobileDark2x.height, 0), tmpMobileDarkPng)

  const whiteDesktopCanvas = tintAlpha(imgDesktopDark, '#FFFFFF')
  const inkDesktopCanvas = tintAlpha(imgDesktopLight, NAVY_HEX)
  const whiteDesktopPath = pubPath('brand/swk-logo-white.png')
  const inkDesktopPath = pubPath('brand/swk-logo-ink.png')
  writePng(whiteDesktopCanvas, whiteDesktopPath)
  writePng(inkDesktopCanvas, inkDesktopPath)

  pngToWebp(iconLight1024, pubPath('brand/web/swk-icon-192.webp'))
  pngToWebp(iconDark1024, pubPath('brand/web/swk-icon-dark-192.webp'))
  pngToWebp(iconLight1024, pubPath('brand/web/swk-icon-compact-light.webp'))
  pngToWebp(iconDark1024, pubPath('brand/web/swk-icon-compact-dark.webp'))
  pngToWebp(tmpMobileLightPng, pubPath('brand/web/swk-logo-compact-light.webp'))
  pngToWebp(tmpMobileDarkPng, pubPath('brand/web/swk-logo-compact-dark.webp'))
  pngToWebp(desktopLightPng, pubPath('brand/web/swk-logo-light.webp'))
  pngToWebp(desktopDarkPng, pubPath('brand/web/swk-logo-dark.webp'))
  pngToWebp(stackedLightPng, pubPath('brand/web/swk-logo-stacked-light.webp'))
  pngToWebp(stackedDarkPng, pubPath('brand/web/swk-logo-stacked-dark.webp'))
  pngToWebp(whiteDesktopPath, pubPath('brand/web/swk-logo-white.webp'))

  // ------------------------------------------------------------------ 2. Monochrome Vector SVGs (public/brand/mono)
  copyFile(kitPath('04_favicons/safari-pinned-tab.svg'), pubPath('brand/mono/swk-icon-mono-navy.svg'))
  copyFile(iconMonoWhiteSvg, pubPath('brand/mono/swk-icon-mono-white.svg'))

  // ------------------------------------------------------------------ 3. True 8K Vector Exports & Core Brand Files
  console.log('Rendering native 8K (7680px) vector brand assets...')
  const svgIcon8k = await loadSvgAtWidth(iconLightSvg, 4500)
  writePng(fitContain(svgIcon8k, 7680, 7680, 0.04), pubPath('brand/swk-emblem-8k-transparent.png'))

  // 8K horizontal lockups (7680x4096 RGBA) from crisp full-res artwork
  writePng(fitContain(imgDesktopDark, 7680, 4096, 0), pubPath('brand/swk-wordmark-8k-transparent.png'))
  writePng(fitContain(imgDesktopLight, 7680, 4096, 0), pubPath('brand/swk-wordmark-light-8k-transparent.png'))

  // Primary root & brand PNGs / SVGs
  copyFile(desktopLightPng, pubPath('swk-logo.png'))
  copyFile(desktopLightPng, pubPath('brand/logo-primary.png'))
  copyFile(desktopLightPng, pubPath('brand/swk-logo.png'))
  copyFile(desktopLightPng, pubPath('brand/swk-full-logo-light.png'))
  copyFile(desktopLightPng, pubPath('brand/swk-properties-horizontal.png'))
  copyFile(desktopLightPng, pubPath('brand/swk-signage-logo.png'))
  copyFile(desktopDarkPng, pubPath('brand/swk-logo-dark.png'))
  copyFile(desktopDarkPng, pubPath('brand/swk-full-logo-dark.png'))
  copyFile(desktopDarkPng, pubPath('brand/swk-logo-gold.png'))
  copyFile(iconLight1024, pubPath('brand/swk-mark.png'))
  copyFile(iconDark1024, pubPath('brand/swk-mark-light.png'))
  copyFile(iconLight1024, pubPath('brand/swk-signage-icon.png'))
  writePng(tintAlpha(imgIconLight, NAVY_HEX, 1024, 1024), pubPath('brand/swk-mark-black.png'))
  copyFile(bayut100, pubPath('brand/swk-watermark.png'))
  copyFile(appIconDark1024, pubPath('brand/swk-app-icon.png'))
  writePng(roundedSquare(imgAppDark, 1024, 0.22), pubPath('brand/swk-app-icon-rounded.png'))

  // Vector SVGs in public/brand/
  copyFile(desktopLightSvg, pubPath('brand/swk-logo.svg'))
  copyFile(iconLightSvg, pubPath('brand/swk-mark.svg'))
  copyFile(iconLightSvg, pubPath('brand/swk-os-emblem.svg'))
  copyFile(desktopLightSvg, pubPath('brand/swk-os-horizontal.svg'))
  copyFile(desktopLightSvg, pubPath('brand/swk-os-master.svg'))
  copyFile(desktopLightSvg, pubPath('brand/swk-os-stacked.svg'))
  copyFile(mobileLightSvg, pubPath('brand/swk-os-wordmark.svg'))
  copyFile(iconLightSvg, pubPath('brand/swk-properties-emblem.svg'))
  copyFile(desktopDarkSvg, pubPath('brand/swk-properties-horizontal-dark.svg'))
  copyFile(desktopLightSvg, pubPath('brand/swk-properties-horizontal.svg'))
  copyFile(desktopLightSvg, pubPath('brand/swk-properties-stacked.svg'))
  copyFile(mobileLightSvg, pubPath('brand/swk-properties-wordmark.svg'))

  // public/brand/os/
  copyFile(iconLight1024, pubPath('brand/os/emblem.png'))
  copyFile(iconLight1024, pubPath('brand/os/swk-mark.png'))
  copyFile(iconLight1024, pubPath('brand/os/SWK_Emblem_Transparent_1024.png'))
  copyFile(iconLightSvg, pubPath('brand/os/SWK_Emblem_Transparent.svg'))
  copyFile(desktopLightPng, pubPath('brand/os/logo-horizontal.png'))
  copyFile(desktopLightPng, pubPath('brand/os/SWK_OS_Horizontal_Logo_Transparent_2048.png'))
  copyFile(desktopLightSvg, pubPath('brand/os/SWK_OS_Horizontal_Logo_Transparent.svg'))
  writePng(fitContain(imgStackedLight, 2048, 2048, 0), pubPath('brand/os/logo-stacked.png'))
  writePng(fitContain(imgStackedLight, 2048, 2048, 0), pubPath('brand/os/SWK_OS_Stacked_Logo_Transparent_2048.png'))
  copyFile(desktopLightSvg, pubPath('brand/os/SWK_OS_Stacked_Logo_Transparent.svg'))
  copyFile(mobileLightSvg, pubPath('brand/os/SWK_OS_Wordmark_Logo_Transparent.svg'))

  // public/brand/site/ & OG
  copyFile(ogDarkJpg, pubPath('brand/site/og-default.jpg'))
  const imgOg = await loadImage(ogDarkJpg)
  writePng(fitContain(imgOg, 1200, 630, 0), pubPath('og.png'))
  const svgIcon2kDark = await loadSvgAtWidth(iconDarkSvg, 1240)
  const svgIcon2kLight = await loadSvgAtWidth(iconLightSvg, 1240)
  writePng(fitContain(svgIcon2kDark, 2048, 2048, 0.04), pubPath('brand/site/swk-emblem-2048.png'))
  writePng(fitContain(svgIcon2kLight, 1024, 1024, 0.04), pubPath('brand/site/swk-emblem-charcoal-1024.png'))
  writePng(fitContain(svgIcon2kLight, 2048, 2048, 0.04), pubPath('brand/site/swk-emblem-charcoal-2048.png'))
  copyFile(iconDarkSvg, pubPath('brand/site/swk-emblem.svg'))
  copyFile(iconLightSvg, pubPath('brand/site/swk-emblem-charcoal.svg'))
  writePng(fitContain(imgDesktopDark, 4096, 2184, 0), pubPath('brand/site/swk-logo-horizontal-4096.png'))
  writePng(fitContain(imgDesktopLight, 4096, 2184, 0), pubPath('brand/site/swk-logo-horizontal-charcoal-4096.png'))
  copyFile(desktopDarkSvg, pubPath('brand/site/swk-logo-horizontal.svg'))
  copyFile(desktopLightSvg, pubPath('brand/site/swk-logo-horizontal-charcoal.svg'))
  writePng(fitContain(imgStackedDark, 4096, 4096, 0), pubPath('brand/site/swk-logo-stacked-4096.png'))
  writePng(fitContain(imgStackedLight, 4096, 4096, 0), pubPath('brand/site/swk-logo-stacked-charcoal-4096.png'))
  copyFile(desktopDarkSvg, pubPath('brand/site/swk-logo-stacked.svg'))
  copyFile(desktopLightSvg, pubPath('brand/site/swk-logo-stacked-charcoal.svg'))
  copyFile(mobileDarkSvg, pubPath('brand/site/swk-wordmark.svg'))
  copyFile(mobileLightSvg, pubPath('brand/site/swk-wordmark-charcoal.svg'))

  // ------------------------------------------------------------------ 4. Corporate Letterhead (public/brand/letterhead)
  copyFile(desktopLightPng, pubPath('brand/letterhead/logo-cropped.png'))
  // Preserve subtle ~8% faint emblem watermark for PDF/DOCX/Print legibility
  const wmCanvas = makeWatermark(imgIconLight, 1024, 1280, 0.075, 0.04)
  writePng(wmCanvas, pubPath('brand/letterhead/watermark.png'))

  // ------------------------------------------------------------------ 5. Favicons & PWA Icons (public/ and public/favicon/)
  const favDirect = [
    ['favicon.ico', '04_favicons/favicon.ico'],
    ['favicon.svg', '04_favicons/favicon.svg'],
    ['safari-pinned-tab.svg', '04_favicons/safari-pinned-tab.svg'],
    ['favicon-16.png', '04_favicons/favicon-16x16.png'],
    ['favicon-32.png', '04_favicons/favicon-32x32.png'],
    ['favicon-48.png', '04_favicons/favicon-48x48.png'],
    ['favicon-96.png', '04_favicons/favicon-96x96.png'],
    ['apple-touch-icon.png', '04_favicons/apple-touch-icon.png'],
    ['favicon-180.png', '04_favicons/apple-touch-icon.png'],
    ['favicon-192.png', '05_app_icons_ios_android_pwa/android-chrome-192x192.png'],
    ['favicon-512.png', '05_app_icons_ios_android_pwa/android-chrome-512x512.png'],
  ]
  for (const dir of ['', 'favicon']) {
    for (const [destName, srcRel] of favDirect) {
      copyFile(kitPath(srcRel), pubPath(dir, destName))
    }
    for (const sz of [64, 128, 256]) {
      writePng(roundedSquare(imgAppDark, sz, 0.2), pubPath(dir, `favicon-${sz}.png`))
    }
  }
  copyFile(kitPath('04_favicons/favicon.svg'), pubPath('favicon-16.svg'))
  copyFile(kitPath('05_app_icons_ios_android_pwa/android-chrome-192x192.png'), pubPath('icon-192.png'))
  copyFile(kitPath('05_app_icons_ios_android_pwa/android-chrome-512x512.png'), pubPath('icon-512.png'))
  copyFile(kitPath('05_app_icons_ios_android_pwa/pwa-maskable-512x512.png'), pubPath('app-icon-512.png'))
  copyFile(kitPath('05_app_icons_ios_android_pwa/pwa-maskable-192x192.png'), pubPath('pwa-maskable-192x192.png'))
  copyFile(kitPath('05_app_icons_ios_android_pwa/pwa-maskable-512x512.png'), pubPath('pwa-maskable-512x512.png'))

  // ------------------------------------------------------------------ 6. Native Expo Mobile App (mobile-native/assets)
  const MN = path.join(ROOT, 'mobile-native', 'assets')
  copyFile(appIconDark1024, path.join(MN, 'icon.png'))
  // Adaptive foreground: 1024x1024 transparent canvas with emblem inside Android 66/108 safe zone
  writePng(fitContain(imgIconDark, 1024, 1024, 0.19), path.join(MN, 'adaptive-foreground.png'))
  // Adaptive monochrome: crisp pure white silhouette in Android safe zone
  const svgMonoWhite = await loadSvgAtWidth(iconMonoWhiteSvg, 900)
  writePng(fitContain(svgMonoWhite, 1024, 1024, 0.21), path.join(MN, 'adaptive-monochrome.png'))
  copyFile(appSplashDark1200, path.join(MN, 'splash-icon.png'))
  copyFile(kitPath('04_favicons/favicon-96x96.png'), path.join(MN, 'favicon.png'))
  copyFile(desktopDarkPng, path.join(MN, 'brand', 'logo-on-dark.png'))
  copyFile(desktopLightPng, path.join(MN, 'brand', 'logo-on-light.png'))
  copyFile(iconDark1024, path.join(MN, 'brand', 'mark.png'))

  // ------------------------------------------------------------------ 7. Legacy Capacitor Mobile App (mobile/)
  const androidRes = path.join(ROOT, 'mobile', 'android', 'app', 'src', 'main', 'res')
  let capCount = 0
  if (fs.existsSync(androidRes)) {
    for (const d of fs.readdirSync(androidRes)) {
      const dd = path.join(androidRes, d)
      if (!fs.statSync(dd).isDirectory()) continue
      for (const f of fs.readdirSync(dd)) {
        if (!f.endsWith('.png')) continue
        const p = path.join(dd, f)
        const old = await loadImage(p)
        const W = old.width
        const H = old.height
        let out = null
        if (f === 'ic_launcher.png') {
          out = fitContain(imgAppDark, W, H, 0)
        } else if (f === 'ic_launcher_round.png') {
          out = roundedSquare(imgAppDark, W, 0.5)
        } else if (f === 'ic_launcher_foreground.png') {
          out = fitContain(imgIconDark, W, H, 0.19)
        } else if (f === 'ic_launcher_monochrome.png') {
          out = fitContain(svgMonoWhite, W, H, 0.21)
        } else if (f === 'ic_stat_swk.png') {
          out = fitContain(svgMonoWhite, W, H, 0.1)
        } else if (f === 'swk_splash_icon.png') {
          out = fitContain(imgIconDark, W, H, 0.2)
        } else if (f === 'splash.png') {
          const c = createCanvas(W, H)
          const ctx = c.getContext('2d')
          ctx.fillStyle = NAVY_HEX
          ctx.fillRect(0, 0, W, H)
          const fg = fitContain(imgStackedDark, W, H, 0.28)
          ctx.drawImage(fg, 0, 0)
          out = c
        }
        if (out) {
          writePng(out, p)
          capCount++
        }
      }
    }
  }
  const iosAssets = path.join(ROOT, 'mobile', 'ios', 'App', 'App', 'Assets.xcassets')
  if (fs.existsSync(iosAssets)) {
    const iosIcon = path.join(iosAssets, 'AppIcon.appiconset', 'AppIcon-512@2x.png')
    if (fs.existsSync(iosIcon)) {
      copyFile(appIconDark1024, iosIcon)
      capCount++
    }
    const splashDir = path.join(iosAssets, 'Splash.imageset')
    if (fs.existsSync(splashDir)) {
      for (const f of fs.readdirSync(splashDir)) {
        if (!f.endsWith('.png')) continue
        const p = path.join(splashDir, f)
        const old = await loadImage(p)
        const c = createCanvas(old.width, old.height)
        const ctx = c.getContext('2d')
        ctx.fillStyle = NAVY_HEX
        ctx.fillRect(0, 0, old.width, old.height)
        ctx.drawImage(fitContain(imgStackedDark, old.width, old.height, 0.26), 0, 0)
        writePng(c, p)
        capCount++
      }
    }
  }

  console.log(`Done! Replaced all web, 8K, letterhead, favicon, PWA, Expo mobile-native, and ${capCount} Capacitor mobile assets.`)
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
