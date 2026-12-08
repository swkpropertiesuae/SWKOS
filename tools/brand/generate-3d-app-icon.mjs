#!/usr/bin/env node
/**
 * Generates luxury 3D Architectural Liquid-Glass & Metallic SWK Properties App Icons
 * directly from the exact official website emblem geometry (public/brand/web/swk-icon-dark.svg).
 *
 * Outputs updated:
 *  - public/brand/master/swk-app-icon-3d.svg
 *  - public/brand/master/swk-app-icon-3d-rounded.svg
 *  - public/app-icon-1024.png
 *  - public/apple-touch-icon.png (180x180)
 *  - public/android-chrome-192x192.png & 512x512.png
 *  - public/pwa-maskable-192x192.png & 512x512.png
 *  - public/icon-192.png & public/icon-512.png
 *  - public/favicon/apple-touch-icon.png
 *  - public/brand/swk-app-icon.png (1024x1024 full-bleed 3D tile)
 *  - public/brand/swk-app-icon-rounded.png (1024x1024 squircle 3D icon)
 *  - public/brand/swk-3d-emblem.png & public/brand/web/swk-3d-emblem.png (transparent 3D extruded emblem)
 *  - mobile-native/assets/icon.png (1024x1024 full-bleed 3D tile)
 *  - mobile-native/assets/adaptive-foreground.png (1024x1024 transparent 3D emblem inside Android 66% safe zone)
 *  - mobile-native/assets/splash-icon.png (1024x1024 transparent 3D emblem)
 */
import fs from 'node:fs'
import path from 'node:path'
import { createRequire } from 'node:module'

const root = path.resolve(import.meta.dirname, '../..')
const { chromium } = createRequire(path.join(root, 'package.json'))('playwright-core')

const srcSvgPath = path.join(root, 'public/brand/web/swk-icon-dark.svg')
const srcSvg = fs.readFileSync(srcSvgPath, 'utf8')

// Parse the exact official <path .../> entries from swk-icon-dark.svg
const pathMatches = [...srcSvg.matchAll(/<path\s+([^>]+?)\/>/g)].map(m => {
  const attrs = m[1]
  const getAttr = name => {
    const r = new RegExp(`${name}="([^"]*)"`).exec(attrs)
    return r ? r[1] : ''
  }
  return {
    fill: getAttr('fill').toUpperCase(),
    stroke: getAttr('stroke').toUpperCase(),
    strokeWidth: getAttr('stroke-width'),
    fillRule: getAttr('fill-rule') || 'evenodd',
    d: getAttr('d'),
  }
})

if (pathMatches.length < 8) {
  throw new Error(`Expected >= 8 paths in ${srcSvgPath}, got ${pathMatches.length}`)
}

function classifyGroup(fill) {
  if (fill === '#FFFFFF') return 'white'
  if (fill === '#47AAE8') return 'midblue'
  if (fill === '#6BCEFC') return 'skyblue'
  return 'silver'
}

function mixHex(c1, c2, t) {
  const p = h => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)]
  const a = p(c1)
  const b = p(c2)
  const v = [0, 1, 2].map(i => Math.round(a[i] + (b[i] - a[i]) * t))
  return `#${v.map(x => x.toString(16).padStart(2, '0')).join('')}`
}

const EXTRUSION_PALETTE = {
  white: { back: '#3d5872', front: '#a7c4dc' },
  midblue: { back: '#06203b', front: '#1c6ca8' },
  skyblue: { back: '#0a335c', front: '#2b88cc' },
  silver: { back: '#1f3042', front: '#617c96' },
}

const FRONT_GRADIENTS = {
  white: 'url(#gradWhite3d)',
  midblue: 'url(#gradMidBlue3d)',
  skyblue: 'url(#gradSkyBlue3d)',
  silver: 'url(#gradSilver3d)',
}

function renderPaths(mapper) {
  return pathMatches
    .map(p => {
      const grp = classifyGroup(p.fill)
      const mapped = mapper(p, grp)
      const strokeAttr = mapped.stroke
        ? ` stroke="${mapped.stroke}" stroke-width="${mapped.strokeWidth || p.strokeWidth || '2.0'}"`
        : ''
      return `<path fill="${mapped.fill}"${strokeAttr} fill-rule="${p.fillRule}" d="${p.d}"/>`
    })
    .join('\n      ')
}

// Build reusable 3D emblem group in original viewBox coords (-16..726, -16..1188 -> width 742, height 1204)
function buildEmblemSvgGroup({ scale, tx, ty, steps = 18, stepDx = 1.25, stepDy = 1.65 }) {
  // 1. Deep soft cast shadow onto obsidian glass surface
  const deepShadow = renderPaths(p => ({
    fill: '#01050b',
    stroke: p.stroke ? '#01050b' : '',
    strokeWidth: p.strokeWidth,
  }))

  // 2. Stepped 3D extrusion walls from back to front
  const extrusionLayers = []
  for (let i = steps; i >= 1; i--) {
    const t = (steps - i) / Math.max(1, steps - 1) // 0 at deepest back -> 1 just behind front face
    const dx = (i * stepDx).toFixed(2)
    const dy = (i * stepDy).toFixed(2)
    const body = renderPaths((p, grp) => {
      const pal = EXTRUSION_PALETTE[grp]
      const col = mixHex(pal.back, pal.front, t)
      return {
        fill: col,
        stroke: p.stroke ? col : '',
        strokeWidth: p.strokeWidth,
      }
    })
    extrusionLayers.push(`<g transform="translate(${dx},${dy})">${body}</g>`)
  }

  // 3. Top-left crisp specular bevel lip (gives bright metallic chamfer along upper-left edges)
  const bevelHighlight = renderPaths((p, grp) => {
    const col = grp === 'white' ? '#ffffff' : grp === 'skyblue' ? '#d8f5ff' : grp === 'midblue' ? '#98dcff' : '#eef7ff'
    return {
      fill: col,
      stroke: col,
      strokeWidth: p.strokeWidth ? String(Math.max(2, Number(p.strokeWidth))) : '2.2',
    }
  })

  // 4. Sculpted metallic/glass front face
  const frontFace = renderPaths((p, grp) => {
    const grad = FRONT_GRADIENTS[grp]
    return {
      fill: grad,
      stroke: p.stroke ? grad : '',
      strokeWidth: p.strokeWidth,
    }
  })

  return `
  <g transform="translate(${tx},${ty}) scale(${scale})" paint-order="stroke fill" stroke-linecap="round" stroke-linejoin="round">
    <!-- Far ambient cast shadow -->
    <g transform="translate(26,42)" opacity="0.72" filter="url(#shadowDeep)">
      ${deepShadow}
    </g>
    <!-- Crisp near occlusion shadow -->
    <g transform="translate(15,24)" opacity="0.62" filter="url(#shadowTight)">
      ${deepShadow}
    </g>
    <!-- Physical 3D extrusion walls -->
    <g>
      ${extrusionLayers.join('\n      ')}
    </g>
    <!-- Top-left beveled specular rim -->
    <g transform="translate(-2.2,-2.4)" opacity="0.88">
      ${bevelHighlight}
    </g>
    <!-- Primary sculpted 3D front face -->
    <g>
      ${frontFace}
    </g>
    <!-- Subtle diagonal studio glass sheen over emblem -->
    <g opacity="0.22" style="mix-blend-mode: screen">
      ${renderPaths(() => ({ fill: 'url(#emblemSheen)', stroke: '' }))}
    </g>
  </g>`
}

function buildMasterIconSvg({ mode }) {
  // mode: 'square' (full-bleed 1024x1024), 'rounded' (Apple squircle on transparent), 'circle' (Android round icon), 'maskable' (safe-zone padded full-bleed), 'emblem' (transparent background), 'adaptive' (Android adaptive foreground)
  const isRounded = mode === 'rounded'
  const isCircle = mode === 'circle'
  const isEmblem = mode === 'emblem'
  const isMaskable = mode === 'maskable'
  const isAdaptive = mode === 'adaptive'

  // Emblem dimensions: 742 x 1204 (aspect ~0.616)
  // Scale cleanly for each target safe zone
  const targetHeight = isAdaptive ? 600 : isMaskable || isCircle ? 670 : isEmblem ? 880 : 790
  const scale = +(targetHeight / 1204).toFixed(5)
  const renderedW = 742 * scale
  const renderedH = 1204 * scale
  // Slightly bias left/up by ~5px so the 3D extrusion shadow optically centers inside the square
  const tx = +((1024 - renderedW) / 2 - 6 + 16 * scale).toFixed(2)
  const ty = +((1024 - renderedH) / 2 - 8 + 16 * scale).toFixed(2)

  // Apple-style continuous rounded square clip (rx=220 on 1024) or Android legacy round clip
  const clipRect = isRounded
    ? '<rect x="28" y="28" width="968" height="968" rx="220" ry="220"/>'
    : isCircle
      ? '<circle cx="512" cy="512" r="484"/>'
      : '<rect x="0" y="0" width="1024" height="1024"/>'

  const bgTile = isEmblem || isAdaptive
    ? ''
    : `
  <g ${isRounded || isCircle ? 'filter="url(#tileDropShadow)"' : ''}>
    <g clip-path="url(#tileClip)">
      <!-- Sculpted 3D Obsidian / Midnight Sapphire Cushion Base -->
      <rect x="0" y="0" width="1024" height="1024" fill="url(#tileBaseGrad)"/>

      <!-- Upper-left directional key light bloom -->
      <ellipse cx="260" cy="210" rx="560" ry="490" fill="url(#tileKeyLight)"/>

      <!-- Cerulean backlight halo behind Emirates Towers -->
      <ellipse cx="512" cy="520" rx="430" ry="450" fill="url(#towerAura)"/>

      <!-- Subtle architectural diagonal studio grid sheen -->
      <path d="M0,0 L1024,0 L1024,440 Q520,560 0,360 Z" fill="url(#glassDomeSheen)"/>

      <!-- Bottom reflective marble plinth horizon shimmer -->
      <ellipse cx="512" cy="915" rx="340" ry="72" fill="url(#plinthGlow)"/>

      <!-- Subtle bottom-right inner vignette for pillow convexity -->
      <rect x="0" y="0" width="1024" height="1024" fill="url(#tileVignette)"/>

      <!-- Inner architectural recessed titanium rim -->
      ${
        isRounded
          ? `<rect x="46" y="46" width="932" height="932" rx="204" ry="204" fill="none" stroke="url(#innerRimGrad)" stroke-width="3" opacity="0.62"/>
             <rect x="31" y="31" width="962" height="962" rx="217" ry="217" fill="none" stroke="url(#outerBevelGrad)" stroke-width="6"/>`
          : isCircle
            ? `<circle cx="512" cy="512" r="466" fill="none" stroke="url(#innerRimGrad)" stroke-width="3" opacity="0.62"/>
               <circle cx="512" cy="512" r="481" fill="none" stroke="url(#outerBevelGrad)" stroke-width="6"/>`
            : `<rect x="3" y="3" width="1018" height="1018" fill="none" stroke="url(#outerBevelGrad)" stroke-width="6" opacity="0.45"/>`
      }
    </g>
  </g>`

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024" width="1024" height="1024" shape-rendering="geometricPrecision">
  <defs>
    <clipPath id="tileClip">${clipRect}</clipPath>

    <filter id="tileDropShadow" x="-10%" y="-10%" width="120%" height="125%">
      <feDropShadow dx="0" dy="18" stdDeviation="16" flood-color="#010710" flood-opacity="0.48"/>
    </filter>
    <filter id="shadowDeep" x="-25%" y="-25%" width="160%" height="160%">
      <feGaussianBlur stdDeviation="24"/>
    </filter>
    <filter id="shadowTight" x="-20%" y="-20%" width="150%" height="150%">
      <feGaussianBlur stdDeviation="7"/>
    </filter>

    <!-- 3D Tile Lighting Gradients -->
    <radialGradient id="tileBaseGrad" cx="30%" cy="22%" r="92%" fx="25%" fy="18%">
      <stop offset="0%" stop-color="#173f66"/>
      <stop offset="38%" stop-color="#0b2238"/>
      <stop offset="76%" stop-color="#061423"/>
      <stop offset="100%" stop-color="#020810"/>
    </radialGradient>
    <radialGradient id="tileKeyLight" cx="50%" cy="50%" r="50%">
      <stop offset="0%" stop-color="#47b4f5" stop-opacity="0.22"/>
      <stop offset="55%" stop-color="#1b6296" stop-opacity="0.08"/>
      <stop offset="100%" stop-color="#071726" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="towerAura" cx="50%" cy="48%" r="50%">
      <stop offset="0%" stop-color="#3ca4e6" stop-opacity="0.34"/>
      <stop offset="48%" stop-color="#175987" stop-opacity="0.14"/>
      <stop offset="100%" stop-color="#061423" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="glassDomeSheen" x1="12%" y1="0%" x2="72%" y2="100%">
      <stop offset="0%" stop-color="#ffffff" stop-opacity="0.20"/>
      <stop offset="35%" stop-color="#b8e6ff" stop-opacity="0.08"/>
      <stop offset="100%" stop-color="#ffffff" stop-opacity="0"/>
    </linearGradient>
    <radialGradient id="plinthGlow" cx="50%" cy="50%" r="50%">
      <stop offset="0%" stop-color="#6bcefc" stop-opacity="0.26"/>
      <stop offset="65%" stop-color="#1d6aa0" stop-opacity="0.07"/>
      <stop offset="100%" stop-color="#061423" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="tileVignette" cx="46%" cy="42%" r="68%">
      <stop offset="60%" stop-color="#000000" stop-opacity="0"/>
      <stop offset="100%" stop-color="#00050a" stop-opacity="0.56"/>
    </radialGradient>
    <linearGradient id="outerBevelGrad" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#b7e8ff" stop-opacity="0.88"/>
      <stop offset="28%" stop-color="#5ab8eb" stop-opacity="0.45"/>
      <stop offset="62%" stop-color="#153c61" stop-opacity="0.40"/>
      <stop offset="100%" stop-color="#01050a" stop-opacity="0.90"/>
    </linearGradient>
    <linearGradient id="innerRimGrad" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#ffffff" stop-opacity="0.48"/>
      <stop offset="45%" stop-color="#6bcefc" stop-opacity="0.16"/>
      <stop offset="100%" stop-color="#020810" stop-opacity="0.55"/>
    </linearGradient>

    <!-- 3D Metallic / Crystal Emblem Front-Face Gradients -->
    <linearGradient id="gradWhite3d" x1="10%" y1="0%" x2="90%" y2="100%">
      <stop offset="0%" stop-color="#ffffff"/>
      <stop offset="48%" stop-color="#f3f9ff"/>
      <stop offset="82%" stop-color="#d5e6f5"/>
      <stop offset="100%" stop-color="#b5cfe3"/>
    </linearGradient>
    <linearGradient id="gradSkyBlue3d" x1="8%" y1="0%" x2="92%" y2="100%">
      <stop offset="0%" stop-color="#c4eeff"/>
      <stop offset="32%" stop-color="#76d3ff"/>
      <stop offset="72%" stop-color="#3ba3e3"/>
      <stop offset="100%" stop-color="#186ba8"/>
    </linearGradient>
    <linearGradient id="gradMidBlue3d" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#87daff"/>
      <stop offset="42%" stop-color="#45a8e6"/>
      <stop offset="100%" stop-color="#155d94"/>
    </linearGradient>
    <linearGradient id="gradSilver3d" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#edf6fd"/>
      <stop offset="45%" stop-color="#aec6dc"/>
      <stop offset="100%" stop-color="#647f99"/>
    </linearGradient>
    <linearGradient id="emblemSheen" x1="0%" y1="0%" x2="65%" y2="75%">
      <stop offset="0%" stop-color="#ffffff" stop-opacity="0.95"/>
      <stop offset="38%" stop-color="#ffffff" stop-opacity="0.18"/>
      <stop offset="52%" stop-color="#ffffff" stop-opacity="0"/>
      <stop offset="100%" stop-color="#ffffff" stop-opacity="0"/>
    </linearGradient>
  </defs>
  ${bgTile}
  ${buildEmblemSvgGroup({ scale, tx, ty })}
</svg>`
}

// Write master 3D SVGs
const svgSquare = buildMasterIconSvg({ mode: 'square' })
const svgRounded = buildMasterIconSvg({ mode: 'rounded' })
const svgCircle = buildMasterIconSvg({ mode: 'circle' })
const svgMaskable = buildMasterIconSvg({ mode: 'maskable' })
const svgAdaptive = buildMasterIconSvg({ mode: 'adaptive' })
const svgEmblem = buildMasterIconSvg({ mode: 'emblem' })

fs.writeFileSync(path.join(root, 'public/brand/master/swk-app-icon-3d.svg'), svgSquare)
fs.writeFileSync(path.join(root, 'public/brand/master/swk-app-icon-3d-rounded.svg'), svgRounded)

async function renderPng(page, svgMarkup, size, outRelPaths, omitBackground = false) {
  await page.setViewportSize({ width: size, height: size })
  await page.setContent(
    `<!doctype html><html><head><style>html,body{margin:0;padding:0;width:${size}px;height:${size}px;overflow:hidden;background:transparent;}svg{display:block;width:${size}px;height:${size}px;}</style></head><body>${svgMarkup}</body></html>`,
    { waitUntil: 'load' },
  )
  const buf = await page.screenshot({ type: 'png', omitBackground })
  for (const rel of outRelPaths) {
    const abs = path.join(root, rel)
    fs.mkdirSync(path.dirname(abs), { recursive: true })
    fs.writeFileSync(abs, buf)
  }
  console.log(`  rendered ${size}x${size} -> ${outRelPaths.join(', ')}`)
}

const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH || '/usr/bin/google-chrome',
  headless: true,
})
try {
  const ctx = await browser.newContext({ deviceScaleFactor: 1 })
  const page = await ctx.newPage()

  // 1. Full-bleed square 3D app icons (iOS, Capacitor iOS, Expo, PWA any, Apple Touch Icon)
  await renderPng(page, svgSquare, 1024, [
    'public/app-icon-1024.png',
    'public/brand/swk-app-icon.png',
    'mobile-native/assets/icon.png',
    'mobile/ios/App/App/Assets.xcassets/AppIcon.appiconset/AppIcon-512@2x.png',
  ])
  await renderPng(page, svgSquare, 512, [
    'public/android-chrome-512x512.png',
    'public/icon-512.png',
    'public/app-icon-512.png',
  ])
  await renderPng(page, svgSquare, 192, [
    'public/android-chrome-192x192.png',
    'public/icon-192.png',
  ])
  await renderPng(page, svgSquare, 180, [
    'public/apple-touch-icon.png',
    'public/favicon/apple-touch-icon.png',
  ])

  // 2. Maskable PWA 3D icons (extra safe-zone padding so Android circular/squircle masks never clip spires)
  await renderPng(page, svgMaskable, 512, ['public/pwa-maskable-512x512.png'])
  await renderPng(page, svgMaskable, 192, ['public/pwa-maskable-192x192.png'])

  // 3. Rounded squircle 3D icon (for Web UI Login, MobileAppsPage, Welcome Banner, Public Listing)
  await renderPng(
    page,
    svgRounded,
    1024,
    ['public/brand/swk-app-icon-rounded.png'],
    true,
  )

  // 4. Transparent 3D extruded emblem (for Android Adaptive Foreground, Splash Screen, Web 3D emblem)
  await renderPng(
    page,
    svgAdaptive,
    1024,
    ['mobile-native/assets/adaptive-foreground.png'],
    true,
  )
  await renderPng(
    page,
    svgEmblem,
    1024,
    [
      'mobile-native/assets/splash-icon.png',
      'public/brand/swk-3d-emblem.png',
      'public/brand/web/swk-3d-emblem.png',
    ],
    true,
  )

  // 5. Capacitor Android mipmaps & splash icons (every density kept 100% synced with Expo & PWA 3D icon)
  const androidDensities = [
    ['mdpi', 48, 108, 240],
    ['hdpi', 72, 162, 360],
    ['xhdpi', 96, 216, 480],
    ['xxhdpi', 144, 324, 720],
    ['xxxhdpi', 192, 432, 960],
  ]
  for (const [density, launcherSz, fgSz, splashSz] of androidDensities) {
    await renderPng(page, svgRounded, launcherSz, [`mobile/android/app/src/main/res/mipmap-${density}/ic_launcher.png`], true)
    await renderPng(page, svgCircle, launcherSz, [`mobile/android/app/src/main/res/mipmap-${density}/ic_launcher_round.png`], true)
    await renderPng(page, svgAdaptive, fgSz, [`mobile/android/app/src/main/res/mipmap-${density}/ic_launcher_foreground.png`], true)
    await renderPng(page, svgEmblem, splashSz, [`mobile/android/app/src/main/res/drawable-${density}/swk_splash_icon.png`], true)
  }

  console.log('✅ Generated all 3D SWK Properties app icons successfully!')
} finally {
  await browser.close()
}
