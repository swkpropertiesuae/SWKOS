#!/usr/bin/env node
/**
 * Sync and install the exact official SWK Properties website brand kit
 * (from swkpropertiesuae.com: logo, standalone icon, darkened transparent favicons,
 * OG artwork, corporate letterhead & watermark, PWA icons, Expo mobile-native, and Capacitor mobile).
 *
 * Usage:
 *   node tools/brand/install-website-brand.mjs <path-to-website-public-dir>
 */
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { createCanvas, loadImage } from '@napi-rs/canvas'

const SRC_PUB = process.argv[2]
if (!SRC_PUB || !fs.existsSync(SRC_PUB)) {
  console.error('Usage: node tools/brand/install-website-brand.mjs <website-public-dir>')
  process.exit(1)
}

const ROOT = path.resolve(import.meta.dirname, '../..')
const PUB = path.join(ROOT, 'public')
const NAVY_BG = '#071726' // Exact Midnight Navy used on swkpropertiesuae.com & og-default.jpg

const srcPath = (...segs) => path.join(SRC_PUB, ...segs)
const pubPath = (...segs) => path.join(PUB, ...segs)
const ensureDir = (p) => fs.mkdirSync(path.dirname(p), { recursive: true })

function copyFile(src, dest) {
  if (!fs.existsSync(src)) throw new Error(`Missing source asset: ${src}`)
  ensureDir(dest)
  fs.copyFileSync(src, dest)
}

function writePng(canvas, dest) {
  ensureDir(dest)
  fs.writeFileSync(dest, canvas.toBuffer('image/png'))
}

/** Save an opaque RGB PNG (no alpha channel — required by Apple App Store for iOS App Icons). */
function writeOpaqueRgbPng(canvas, dest) {
  ensureDir(dest)
  const tmp = `${dest}.tmp.rgba.png`
  fs.writeFileSync(tmp, canvas.toBuffer('image/png'))
  try {
    execFileSync('python3', [
      '-c',
      `from PIL import Image; im = Image.open(${JSON.stringify(tmp)}).convert('RGB'); im.save(${JSON.stringify(dest)}, 'PNG', optimize=True)`,
    ])
  } finally {
    fs.rmSync(tmp, { force: true })
  }
}

/** Lanczos resize a PNG/JPEG file using Pillow (preserves exact RGBA transparency & sharpness). */
function resizeWithPillow(srcFile, destFile, w, h, mode = 'RGBA') {
  ensureDir(destFile)
  execFileSync('python3', [
    '-c',
    `from PIL import Image; im = Image.open(${JSON.stringify(srcFile)}).convert(${JSON.stringify(mode)}); im = im.resize((${w}, ${h}), Image.Resampling.LANCZOS); im.save(${JSON.stringify(destFile)}, 'PNG', optimize=True)`,
  ])
}

/** Convert PNG to lossless WebP via Pillow. */
function pngToWebp(pngFile, webpFile) {
  ensureDir(webpFile)
  execFileSync('python3', [
    '-c',
    `from PIL import Image; im = Image.open(${JSON.stringify(pngFile)}).convert('RGBA'); im.save(${JSON.stringify(webpFile)}, 'WEBP', lossless=True, quality=100, method=6)`,
  ])
}

/** Load an SVG scaled cleanly via root width/height attributes for native vector rasterization. */
async function loadSvgAtWidth(svgFile, targetWidth) {
  let svg = fs.readFileSync(svgFile, 'utf8')
  const vb = svg.match(/viewBox="([^"]+)"/)
  if (!vb) throw new Error(`Missing viewBox in ${svgFile}`)
  const parts = vb[1].trim().split(/[\s,]+/).map(Number)
  const vw = parts[2]
  const vh = parts[3]
  const targetHeight = Math.max(1, Math.round((targetWidth * vh) / vw))
  if (/\bwidth="[^"]+"/.test(svg)) {
    svg = svg.replace(/\bwidth="[^"]+"/, `width="${targetWidth}"`)
  } else {
    svg = svg.replace(/<svg\b/, `<svg width="${targetWidth}"`)
  }
  if (/\bheight="[^"]+"/.test(svg)) {
    svg = svg.replace(/\bheight="[^"]+"/, `height="${targetHeight}"`)
  } else {
    svg = svg.replace(/<svg\b/, `<svg height="${targetHeight}"`)
  }
  return await loadImage(Buffer.from(svg, 'utf8'))
}

/** Fit image centered inside transparent W x H canvas with optional padding fraction. */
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

/** Exact flat official Midnight Navy (#071726) square tile with centered website dark icon. */
function makeNavyAppIconCanvas(iconImg, size, padFrac = 0.14, radiusFrac = 0) {
  const canvas = createCanvas(size, size)
  const ctx = canvas.getContext('2d')
  if (radiusFrac > 0) {
    const r = Math.round(size * radiusFrac)
    ctx.beginPath()
    ctx.roundRect(0, 0, size, size, r)
    ctx.closePath()
    ctx.clip()
  }
  ctx.fillStyle = NAVY_BG
  ctx.fillRect(0, 0, size, size)
  const fitted = fitContain(iconImg, size, size, padFrac)
  ctx.drawImage(fitted, 0, 0)
  return canvas
}

/** Single-color tinted version preserving alpha channel. */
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

/** Subtle centered document watermark from the exact website light emblem. */
function makeWatermark(img, w, h, alpha = 0.075, padFrac = 0.06) {
  const canvas = createCanvas(w, h)
  const ctx = canvas.getContext('2d')
  ctx.globalAlpha = alpha
  const fitted = fitContain(img, w, h, padFrac)
  ctx.drawImage(fitted, 0, 0)
  return canvas
}

/** Dual-contrast photo watermark (exact dark-surface website lockup with subtle navy outer halo). */
function makeDualWatermark(darkLogoImg, w, h, alpha = 1.0, pill = false) {
  const canvas = createCanvas(w, h)
  const ctx = canvas.getContext('2d')
  ctx.globalAlpha = alpha
  if (pill) {
    const pad = Math.round(h * 0.08)
    ctx.fillStyle = 'rgba(7, 23, 38, 0.88)'
    ctx.beginPath()
    ctx.roundRect(pad, pad, w - pad * 2, h - pad * 2, Math.round(h * 0.18))
    ctx.fill()
    ctx.strokeStyle = 'rgba(43, 133, 190, 0.65)'
    ctx.lineWidth = Math.max(2, Math.round(h * 0.008))
    ctx.stroke()
    const fitted = fitContain(darkLogoImg, w, h, 0.16)
    ctx.drawImage(fitted, 0, 0)
    return canvas
  }
  const fitted = fitContain(darkLogoImg, w, h, 0.08)
  ctx.save()
  ctx.shadowColor = 'rgba(7, 23, 38, 0.88)'
  ctx.shadowBlur = Math.round(h * 0.032)
  ctx.shadowOffsetX = 0
  ctx.shadowOffsetY = Math.round(h * 0.006)
  ctx.drawImage(fitted, 0, 0)
  ctx.restore()
  ctx.drawImage(fitted, 0, 0)
  return canvas
}

async function main() {
  console.log('Syncing exact SWK Properties website brand kit from:', SRC_PUB)

  // Source files in swkpropertiesuae.com/public
  const sLogoDesktopLightSvg = srcPath('brand/swk-logo-desktop-light.svg')
  const sLogoDesktopDarkSvg = srcPath('brand/swk-logo-desktop-dark.svg')
  const sLogoMobileLightSvg = srcPath('brand/swk-logo-mobile-light.svg')
  const sLogoMobileDarkSvg = srcPath('brand/swk-logo-mobile-dark.svg')
  const sLogoHorizLightWebp = srcPath('brand/swk-logo-horizontal-light.webp')
  const sLogoHorizDarkWebp = srcPath('brand/swk-logo-horizontal-dark.webp')
  const sLogoMobLightWebp = srcPath('brand/swk-logo-mobile-light.webp')
  const sLogoMobDarkWebp = srcPath('brand/swk-logo-mobile-dark.webp')
  const sIconLightSvg = srcPath('brand/swk-icon-light.svg')
  const sIconDarkSvg = srcPath('brand/swk-icon-dark.svg')
  const sIconLightWebp = srcPath('brand/swk-icon-light.webp')
  const sIconDarkWebp = srcPath('brand/swk-icon-dark.webp')
  const sIconMonoNavySvg = srcPath('brand/swk-icon-mono-navy.svg')
  const sIconMonoWhiteSvg = srcPath('brand/swk-icon-mono-white.svg')
  const sIconSquare1080 = srcPath('brand/swk-icon-square-1080.png')
  const sAppIcon1024 = srcPath('app-icon-1024.png')
  const sOgDefault = srcPath('og-default.jpg')

  // ------------------------------------------------------------------ 1. Exact Website Brand SVGs & WebPs
  // Direct website paths in public/brand/ (matches BrandLockup & BrandIcon on swkpropertiesuae.com 1:1)
  copyFile(sLogoHorizLightWebp, pubPath('brand/swk-logo-horizontal-light.webp'))
  copyFile(sLogoHorizDarkWebp, pubPath('brand/swk-logo-horizontal-dark.webp'))
  copyFile(sLogoMobLightWebp, pubPath('brand/swk-logo-mobile-light.webp'))
  copyFile(sLogoMobDarkWebp, pubPath('brand/swk-logo-mobile-dark.webp'))
  copyFile(sIconLightWebp, pubPath('brand/swk-icon-light.webp'))
  copyFile(sIconDarkWebp, pubPath('brand/swk-icon-dark.webp'))
  copyFile(sIconSquare1080, pubPath('brand/swk-icon-square-1080.png'))

  // public/brand/web/ SVGs & WebPs
  copyFile(sLogoDesktopLightSvg, pubPath('brand/web/swk-logo-desktop-light.svg'))
  copyFile(sLogoDesktopDarkSvg, pubPath('brand/web/swk-logo-desktop-dark.svg'))
  copyFile(sLogoMobileLightSvg, pubPath('brand/web/swk-logo-mobile-light.svg'))
  copyFile(sLogoMobileDarkSvg, pubPath('brand/web/swk-logo-mobile-dark.svg'))
  copyFile(sIconLightSvg, pubPath('brand/web/swk-icon-light.svg'))
  copyFile(sIconDarkSvg, pubPath('brand/web/swk-icon-dark.svg'))
  copyFile(sLogoHorizLightWebp, pubPath('brand/web/swk-logo-light.webp'))
  copyFile(sLogoHorizDarkWebp, pubPath('brand/web/swk-logo-dark.webp'))
  copyFile(sLogoMobLightWebp, pubPath('brand/web/swk-logo-compact-light.webp'))
  copyFile(sLogoMobDarkWebp, pubPath('brand/web/swk-logo-compact-dark.webp'))
  copyFile(sLogoHorizLightWebp, pubPath('brand/web/swk-logo-stacked-light.webp'))
  copyFile(sLogoHorizDarkWebp, pubPath('brand/web/swk-logo-stacked-dark.webp'))
  copyFile(sIconLightWebp, pubPath('brand/web/swk-icon-192.webp'))
  copyFile(sIconLightWebp, pubPath('brand/web/swk-icon-compact-light.webp'))
  copyFile(sIconDarkWebp, pubPath('brand/web/swk-icon-dark-192.webp'))
  copyFile(sIconDarkWebp, pubPath('brand/web/swk-icon-compact-dark.webp'))

  // public/brand/master/ SVGs
  copyFile(sLogoDesktopLightSvg, pubPath('brand/master/swk-logo-light.svg'))
  copyFile(sLogoDesktopDarkSvg, pubPath('brand/master/swk-logo-dark.svg'))
  copyFile(sLogoDesktopLightSvg, pubPath('brand/master/swk-logo-nav-light.svg'))
  copyFile(sLogoDesktopDarkSvg, pubPath('brand/master/swk-logo-nav-dark.svg'))
  copyFile(sLogoDesktopLightSvg, pubPath('brand/master/swk-logo-desktop-light.svg'))
  copyFile(sLogoDesktopDarkSvg, pubPath('brand/master/swk-logo-desktop-dark.svg'))
  copyFile(sLogoMobileLightSvg, pubPath('brand/master/swk-logo-mobile-light.svg'))
  copyFile(sLogoMobileDarkSvg, pubPath('brand/master/swk-logo-mobile-dark.svg'))
  copyFile(sLogoDesktopLightSvg, pubPath('brand/master/swk-logo-stacked-light.svg'))
  copyFile(sLogoDesktopDarkSvg, pubPath('brand/master/swk-logo-stacked-dark.svg'))
  copyFile(sIconLightSvg, pubPath('brand/master/swk-icon-light.svg'))
  copyFile(sIconDarkSvg, pubPath('brand/master/swk-icon-dark.svg'))
  copyFile(sIconLightSvg, pubPath('brand/master/swk-app-icon-3d.svg'))
  copyFile(sIconLightSvg, pubPath('brand/master/swk-app-icon-3d-rounded.svg'))

  // public/brand/mono/
  copyFile(sIconMonoNavySvg, pubPath('brand/mono/swk-icon-mono-navy.svg'))
  copyFile(sIconMonoWhiteSvg, pubPath('brand/mono/swk-icon-mono-white.svg'))

  // Legacy SVG paths in public/brand/, public/brand/os/, public/brand/site/
  for (const dest of [
    'brand/swk-logo.svg',
    'brand/swk-os-wordmark.svg',
    'brand/swk-properties-wordmark.svg',
    'brand/os/SWK_OS_Horizontal_Logo_Transparent.svg',
    'brand/os/SWK_OS_Stacked_Logo_Transparent.svg',
    'brand/os/SWK_OS_Wordmark_Logo_Transparent.svg',
    'brand/site/swk-logo-horizontal-charcoal.svg',
    'brand/site/swk-logo-stacked-charcoal.svg',
    'brand/site/swk-wordmark-charcoal.svg',
  ]) {
    copyFile(sLogoDesktopLightSvg, pubPath(dest))
  }
  for (const dest of [
    'brand/site/swk-logo-horizontal.svg',
    'brand/site/swk-logo-stacked.svg',
    'brand/site/swk-wordmark.svg',
  ]) {
    copyFile(sLogoDesktopDarkSvg, pubPath(dest))
  }
  for (const dest of [
    'brand/swk-mark.svg',
    'brand/swk-os-emblem.svg',
    'brand/swk-properties-emblem.svg',
    'brand/os/SWK_Emblem_Transparent.svg',
    'brand/site/swk-emblem-charcoal.svg',
  ]) {
    copyFile(sIconLightSvg, pubPath(dest))
  }
  copyFile(sIconDarkSvg, pubPath('brand/site/swk-emblem.svg'))

  // ------------------------------------------------------------------ 2. Native Vector Rasterizations (300+ DPI Print / PDF / DOCX / 8K)
  console.log('Rasterizing exact website vectors for documents, print, watermark, 8K & mobile...')
  const [
    imgLogoLight2624,
    imgLogoDark2624,
    imgLogoLight4096,
    imgLogoDark4096,
    imgIconLight1024,
    imgIconDark1024,
    imgIconLight2048,
    imgIconDark2048,
    imgIconMonoWhite900,
  ] = await Promise.all([
    loadSvgAtWidth(sLogoDesktopLightSvg, 2624),
    loadSvgAtWidth(sLogoDesktopDarkSvg, 2624),
    loadSvgAtWidth(sLogoDesktopLightSvg, 4096),
    loadSvgAtWidth(sLogoDesktopDarkSvg, 4096),
    loadSvgAtWidth(sIconLightSvg, 630),
    loadSvgAtWidth(sIconDarkSvg, 630),
    loadSvgAtWidth(sIconLightSvg, 1260),
    loadSvgAtWidth(sIconDarkSvg, 1260),
    loadSvgAtWidth(sIconMonoWhiteSvg, 600),
  ])

  const lightLockupCanvas = fitContain(imgLogoLight2624, imgLogoLight2624.width, imgLogoLight2624.height, 0)
  const darkLockupCanvas = fitContain(imgLogoDark2624, imgLogoDark2624.width, imgLogoDark2624.height, 0)

  // Corporate Letterhead & ALL Document Logo PNGs (2624x1204 crisp 300+ DPI transparent RGBA)
  const lightLogoDest = pubPath('brand/letterhead/logo-cropped.png')
  writePng(lightLockupCanvas, lightLogoDest)
  for (const dest of [
    'swk-logo.png',
    'brand/logo-primary.png',
    'brand/swk-logo.png',
    'brand/swk-full-logo-light.png',
    'brand/swk-signage-logo.png',
    'brand/web/swk-logo-desktop-light.png',
    'brand/web/swk-wordmark-light.png',
    'brand/os/logo-horizontal.png',
    'brand/os/SWK_OS_Horizontal_Logo_Transparent_2048.png',
  ]) {
    copyFile(lightLogoDest, pubPath(dest))
  }

  const darkLogoDest = pubPath('brand/web/swk-logo-desktop-dark.png')
  writePng(darkLockupCanvas, darkLogoDest)
  for (const dest of [
    'brand/swk-logo-dark.png',
    'brand/swk-full-logo-dark.png',
    'brand/swk-logo-gold.png',
    'brand/web/swk-wordmark-dark.png',
  ]) {
    copyFile(darkLogoDest, pubPath(dest))
  }

  // Stacked & 4K/8K lockup PNGs
  writePng(fitContain(imgLogoLight2624, 1600, 1600, 0.06), pubPath('brand/web/swk-logo-stacked-light.png'))
  writePng(fitContain(imgLogoDark2624, 1600, 1600, 0.06), pubPath('brand/web/swk-logo-stacked-dark.png'))
  writePng(fitContain(imgLogoLight2624, 2048, 2048, 0.06), pubPath('brand/os/logo-stacked.png'))
  writePng(fitContain(imgLogoLight2624, 2048, 2048, 0.06), pubPath('brand/os/SWK_OS_Stacked_Logo_Transparent_2048.png'))

  writePng(fitContain(imgLogoDark4096, 4096, 1880, 0), pubPath('brand/site/swk-logo-horizontal-4096.png'))
  writePng(fitContain(imgLogoLight4096, 4096, 1880, 0), pubPath('brand/site/swk-logo-horizontal-charcoal-4096.png'))
  writePng(fitContain(imgLogoDark4096, 4096, 4096, 0.06), pubPath('brand/site/swk-logo-stacked-4096.png'))
  writePng(fitContain(imgLogoLight4096, 4096, 4096, 0.06), pubPath('brand/site/swk-logo-stacked-charcoal-4096.png'))

  // Pure white & deep ink lockup variants
  const whiteLockupPath = pubPath('brand/swk-logo-white.png')
  writePng(tintAlpha(imgLogoDark2624, '#FFFFFF'), whiteLockupPath)
  pngToWebp(whiteLockupPath, pubPath('brand/web/swk-logo-white.webp'))
  writePng(tintAlpha(imgLogoLight2624, NAVY_BG), pubPath('brand/swk-logo-ink.png'))

  // 8K vector exports (required by tests/premium-suite.ts: 7680x7680 RGBA color type 6)
  console.log('Rendering native 8K (7680x7680 RGBA) vector emblem...')
  const imgIcon8k = await loadSvgAtWidth(sIconLightSvg, 4450)
  writePng(fitContain(imgIcon8k, 7680, 7680, 0.04), pubPath('brand/swk-emblem-8k-transparent.png'))
  writePng(fitContain(imgLogoDark4096, 7680, 3524, 0), pubPath('brand/swk-wordmark-8k-transparent.png'))
  writePng(fitContain(imgLogoLight4096, 7680, 3524, 0), pubPath('brand/swk-wordmark-light-8k-transparent.png'))

  // Standalone square transparent icons (1024x1024 & 2048x2048 RGBA)
  const sqIconLightPath = pubPath('brand/web/swk-icon.png')
  writePng(fitContain(imgIconLight1024, 1024, 1024, 0.04), sqIconLightPath)
  for (const dest of [
    'brand/swk-mark.png',
    'brand/swk-signage-icon.png',
    'brand/os/emblem.png',
    'brand/os/swk-mark.png',
    'brand/os/SWK_Emblem_Transparent_1024.png',
    'brand/site/swk-emblem-charcoal-1024.png',
  ]) {
    copyFile(sqIconLightPath, pubPath(dest))
  }
  const sqIconDarkPath = pubPath('brand/web/swk-icon-dark.png')
  writePng(fitContain(imgIconDark1024, 1024, 1024, 0.04), sqIconDarkPath)
  copyFile(sqIconDarkPath, pubPath('brand/swk-mark-light.png'))
  writePng(tintAlpha(fitContain(imgIconLight1024, 1024, 1024, 0.04), NAVY_BG, 1024, 1024), pubPath('brand/swk-mark-black.png'))

  writePng(fitContain(imgIconDark2048, 2048, 2048, 0.04), pubPath('brand/site/swk-emblem-2048.png'))
  writePng(fitContain(imgIconLight2048, 2048, 2048, 0.04), pubPath('brand/site/swk-emblem-charcoal-2048.png'))

  // Corporate Letterhead Watermark (7.5% alpha subtle centered emblem) & Photo Watermarks
  writePng(makeWatermark(imgIconLight1024, 1024, 1280, 0.075, 0.06), pubPath('brand/letterhead/watermark.png'))
  const dual100Path = pubPath('brand/web/swk-watermark-dual-100.png')
  writePng(makeDualWatermark(imgLogoDark2624, 1600, 780, 1.0, false), dual100Path)
  writePng(makeDualWatermark(imgLogoDark2624, 1600, 780, 0.7, false), pubPath('brand/web/swk-watermark-dual-70.png'))
  writePng(makeDualWatermark(imgLogoDark2624, 1600, 780, 1.0, true), pubPath('brand/web/swk-watermark-pill.png'))
  copyFile(dual100Path, pubPath('brand/swk-watermark.png'))

  // Official App Icon tiles (flat exact website dark emblem on official #071726 Navy)
  const appIconTileSq = makeNavyAppIconCanvas(imgIconDark1024, 1024, 0.13, 0)
  const appIconTileRnd = makeNavyAppIconCanvas(imgIconDark1024, 1024, 0.13, 0.22)
  writeOpaqueRgbPng(appIconTileSq, pubPath('brand/swk-app-icon.png'))
  writePng(appIconTileRnd, pubPath('brand/swk-app-icon-rounded.png'))
  copyFile(pubPath('brand/swk-app-icon-rounded.png'), pubPath('brand/swk-3d-emblem.png'))
  copyFile(pubPath('brand/swk-app-icon-rounded.png'), pubPath('brand/web/swk-3d-emblem.png'))

  // OG images (exact website og-default.jpg + lossless og.png)
  copyFile(sOgDefault, pubPath('brand/site/og-default.jpg'))
  resizeWithPillow(sOgDefault, pubPath('og.png'), 1200, 630, 'RGB')

  // ------------------------------------------------------------------ 3. Exact Website Favicons & PWA Icons (NO background box!)
  const favMap = [
    ['favicon.ico', 'favicon.ico'],
    ['favicon.svg', 'favicon.svg'],
    ['safari-pinned-tab.svg', 'safari-pinned-tab.svg'],
    ['favicon-16.png', 'favicon-16x16.png'],
    ['favicon-32.png', 'favicon-32x32.png'],
    ['favicon-48.png', 'favicon-48x48.png'],
    ['favicon-96.png', 'favicon-96x96.png'],
    ['apple-touch-icon.png', 'apple-touch-icon.png'],
    ['favicon-180.png', 'apple-touch-icon.png'],
    ['favicon-192.png', 'android-chrome-192x192.png'],
    ['favicon-512.png', 'android-chrome-512x512.png'],
  ]
  for (const dir of ['', 'favicon']) {
    for (const [destName, srcName] of favMap) {
      copyFile(srcPath(srcName), pubPath(dir, destName))
    }
    copyFile(srcPath('favicon.svg'), pubPath(dir, 'favicon-16.svg'))
    for (const sz of [64, 128, 256]) {
      resizeWithPillow(sAppIcon1024, pubPath(dir, `favicon-${sz}.png`), sz, sz, 'RGBA')
    }
  }
  // Exact website root filename aliases so index.html & manifest can match swkpropertiesuae.com 1:1
  for (const exactRoot of [
    'favicon-16x16.png',
    'favicon-32x32.png',
    'favicon-48x48.png',
    'favicon-96x96.png',
    'android-chrome-192x192.png',
    'android-chrome-512x512.png',
    'pwa-maskable-192x192.png',
    'pwa-maskable-512x512.png',
    'app-icon-1024.png',
  ]) {
    copyFile(srcPath(exactRoot), pubPath(exactRoot))
  }
  copyFile(srcPath('android-chrome-192x192.png'), pubPath('icon-192.png'))
  copyFile(srcPath('android-chrome-512x512.png'), pubPath('icon-512.png'))
  copyFile(srcPath('pwa-maskable-512x512.png'), pubPath('app-icon-512.png'))

  // ------------------------------------------------------------------ 4. Native Expo Mobile App (mobile-native/assets)
  const MN = path.join(ROOT, 'mobile-native', 'assets')
  writeOpaqueRgbPng(appIconTileSq, path.join(MN, 'icon.png'))
  writePng(fitContain(imgIconDark1024, 1024, 1024, 0.2), path.join(MN, 'adaptive-foreground.png'))
  writePng(fitContain(imgIconMonoWhite900, 1024, 1024, 0.22), path.join(MN, 'adaptive-monochrome.png'))
  writePng(fitContain(imgLogoDark2624, 1200, 1200, 0.12), path.join(MN, 'splash-icon.png'))
  copyFile(srcPath('favicon-96x96.png'), path.join(MN, 'favicon.png'))
  writePng(fitContain(imgLogoDark2624, 2400, 1102, 0), path.join(MN, 'brand', 'logo-on-dark.png'))
  writePng(fitContain(imgLogoLight2624, 2400, 1102, 0), path.join(MN, 'brand', 'logo-on-light.png'))
  copyFile(sqIconDarkPath, path.join(MN, 'brand', 'mark.png'))

  // ------------------------------------------------------------------ 5. Legacy Capacitor Mobile App (mobile/)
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
          out = makeNavyAppIconCanvas(imgIconDark1024, W, 0.13, 0)
        } else if (f === 'ic_launcher_round.png') {
          out = makeNavyAppIconCanvas(imgIconDark1024, W, 0.16, 0.5)
        } else if (f === 'ic_launcher_foreground.png') {
          out = fitContain(imgIconDark1024, W, H, 0.2)
        } else if (f === 'ic_launcher_monochrome.png') {
          out = fitContain(imgIconMonoWhite900, W, H, 0.22)
        } else if (f === 'ic_stat_swk.png') {
          out = fitContain(imgIconMonoWhite900, W, H, 0.1)
        } else if (f === 'swk_splash_icon.png') {
          out = fitContain(imgIconDark1024, W, H, 0.2)
        } else if (f === 'splash.png') {
          const c = createCanvas(W, H)
          const ctx = c.getContext('2d')
          ctx.fillStyle = NAVY_BG
          ctx.fillRect(0, 0, W, H)
          const fg = fitContain(imgLogoDark2624, W, H, 0.2)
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
      writeOpaqueRgbPng(appIconTileSq, iosIcon)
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
        ctx.fillStyle = NAVY_BG
        ctx.fillRect(0, 0, old.width, old.height)
        ctx.drawImage(fitContain(imgLogoDark2624, old.width, old.height, 0.2), 0, 0)
        writePng(c, p)
        capCount++
      }
    }
  }

  // Record provenance hash manifest
  const hashFiles = [
    'brand/swk-logo-horizontal-light.webp',
    'brand/swk-logo-horizontal-dark.webp',
    'brand/swk-icon-light.webp',
    'brand/swk-icon-dark.webp',
    'brand/letterhead/logo-cropped.png',
    'brand/letterhead/watermark.png',
    'favicon.svg',
    'favicon.ico',
    'apple-touch-icon.png',
    'android-chrome-192x192.png',
    'android-chrome-512x512.png',
    'app-icon-1024.png',
    'brand/site/og-default.jpg',
  ]
  const manifest = {}
  for (const rel of hashFiles) {
    manifest[rel] = crypto.createHash('sha256').update(fs.readFileSync(pubPath(rel))).digest('hex').slice(0, 16)
  }
  fs.writeFileSync(
    path.join(path.dirname(new URL(import.meta.url).pathname), 'SOURCE.json'),
    JSON.stringify({ source: 'swkpropertiesuae/swkpropertiesuae.com (7d18c81)', files: manifest }, null, 2) + '\n',
  )

  console.log(`Done! Synced exact website logo, icon, favicons, documents letterhead/watermark, 8K, PWA, Expo mobile-native, and ${capCount} Capacitor mobile assets.`)
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
