#!/usr/bin/env node
/**
 * Reusable Standalone Static Microsite Exporter for SWK Properties Off-Plan Launches.
 *
 * Generates a 100% self-contained Netlify / Cloudflare Pages drop-in bundle under `exports/<slug>/`:
 *   - index.html             (Mobile-first SWK 2026-2027 500px card-app with interactive Unit Finder,
 *                             Floor Plan <dialog> Lightbox, Amenities Shortlist, Gallery, 16:9/9:16
 *                             Narrated Video Switcher, Payment Calculator, Downloads Vault, Drive Times,
 *                             EOI Desk & WhatsApp Broadcast Modal)
 *   - assets/*               (Renders, Floorplans, OG card, SWK Logos, Brochure PDF, Payment Plan PDF,
 *                             Editable PPTX Deck, Narrated 16:9 Film & 9:16 Reel)
 *   - whatsapp-message.txt   (Dedicated emoji-formatted WhatsApp broadcast message)
 *   - _headers & netlify.toml
 *
 * Usage:
 *   node tools/offplan-export/build-standalone.mjs --slug kyomi-by-anax [--url https://kyomi-anax.netlify.app]
 *   node tools/offplan-export/build-standalone.mjs --all
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const REPO_ROOT = path.resolve(__dirname, '..', '..')

function esc(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

function fmtCompact(n) {
  if (!n || n <= 0) return 'On Request'
  if (n >= 1_000_000) return `AED ${(n / 1_000_000).toFixed(2).replace(/\.?0+$/, '')}M`
  return `AED ${Math.round(n / 1000)}K`
}

function scrubContacts(raw) {
  return String(raw ?? '')
    .replace(/\b800[\s-]*(?:[A-Z]{3,10}|\d{3,6})\b/gi, 'SWK Advisory')
    .replace(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g, m => (m.toLowerCase() === 'info@swkpropertiesuae.com' ? m : 'info@swkpropertiesuae.com'))
    .replace(/(?:\+\d[\d ()-]{6,16}\d|00\d[\d ()-]{7,16}\d)/g, m => (m.replace(/\D/g, '') === '971551554680' ? m : '+971 55 155 4680'))
}

function buildWhatsAppBroadcast(spec, shareUrl) {
  const emoji = spec.heroEmoji || '✨'
  const cats = [
    ['studio', 'Studio'],
    ['1', '1 BHK'],
    ['2', '2 BHK'],
    ['3+', '3 BHK'],
    ['ph', 'Penthouses'],
    ['villa', 'Villas'],
  ]
  const present = []
  const prices = []
  for (const [k, label] of cats) {
    const items = (spec.floorplanPages || []).filter(u => u.category === k)
    if (!items.length) continue
    present.push(label)
    const minP = Math.min(...items.map(u => u.priceAed).filter(n => typeof n === 'number' && n > 0))
    if (Number.isFinite(minP)) prices.push(`${label} from ${fmtCompact(minP)}`)
  }
  const unitLine = present.length ? present.join(' | ') : (spec.totalUnitsLabel || 'Apartments')
  const priceLine = prices.length ? prices.join(' | ') : `Starting from ${fmtCompact(spec.fromPriceAed)}`
  const eoiLine = (spec.eoi?.tiers || []).map(t => `${t.label} ${t.amount}`).join(' | ') || 'Studio & 1 BHK AED 50K | 2 BHK & above AED 100K'
  const highlights = (spec.highlights || []).slice(0, 6).join(' • ')

  return scrubContacts([
    `${emoji} *${String(spec.title || '').toUpperCase()}* ${emoji}`,
    spec.tagline || `${spec.community}, ${spec.emirate || 'Dubai'}`,
    '',
    `🏢 ${unitLine}`,
    `💰 ${priceLine}`,
    `📆 ${spec.paymentPlanLabel} Payment Plan | Handover ${spec.handover}`,
    `🎯 EOI: ${eoiLine}`,
    '',
    '✨ *Project Highlights*',
    `${highlights} & more`,
    '',
    '👉 Explore full listing, unit finder, floor plans, photos, films & payment plan here:',
    `🔗 ${shareUrl}`,
    '',
    '📲 For inquiries, contact:',
    'SWK PROPERTIES',
    '📞 +971 55 155 4680',
    '✉️ info@swkpropertiesuae.com',
    '',
    spec.eoi?.priorityNote || 'Pay 10% and get priority allocation of units. Submit your EOI today!',
  ].join('\n'))
}

function buildStandaloneHtml(spec, assets, shareUrl, waMessage) {
  const safeJson = JSON.stringify({
    slug: spec.slug,
    title: spec.title,
    shortName: spec.shortName,
    developer: spec.developer,
    community: spec.community,
    emirate: spec.emirate || 'Dubai',
    tagline: spec.tagline,
    handover: spec.handover,
    paymentPlanLabel: spec.paymentPlanLabel,
    fromPriceAed: spec.fromPriceAed,
    units: (spec.floorplanPages || []).map((u, idx) => ({
      id: u.id || `u-${idx}`,
      category: u.category || '1',
      title: u.title || u.label || `Unit ${idx + 1}`,
      subtitle: u.subtitle || '',
      view: u.view || '',
      levels: u.levels || '',
      areaMinSqft: u.areaMinSqft || u.totalSqft || null,
      areaMaxSqft: u.areaMaxSqft || u.areaMinSqft || null,
      priceAed: u.priceAed || null,
      floorPlan: u.file && assets.files.has(u.file) ? `./assets/${u.file}` : null,
      features: u.features || [],
    })),
    milestones: spec.milestones || [],
    amenityGroups: (spec.amenityGroups || []).map(g => ({
      key: g.key,
      label: g.label,
      image: g.image && assets.files.has(g.image) ? `./assets/${g.image}` : null,
      items: g.items || [],
    })),
    destinations: spec.destinations || [],
    photos: (spec.brochureRenders || [])
      .filter(r => assets.files.has(r.file))
      .map(r => ({ url: `./assets/${r.file}`, title: r.title || spec.title })),
    film: assets.files.has('film.mp4') ? './assets/film.mp4' : null,
    reel: assets.files.has('reel.mp4') ? './assets/reel.mp4' : null,
    waMessage,
  }).replace(/</g, '\\u003c')

  const heroImg = assets.heroFile ? `./assets/${assets.heroFile}` : './assets/og.jpg'
  const ogImg = `${shareUrl.replace(/\/$/, '')}/assets/${assets.files.has('og.jpg') ? 'og.jpg' : assets.heroFile}`
  const waHref = `https://wa.me/971551554680?text=${encodeURIComponent(`Hi SWK Properties, I'd like live availability, floor plans & payment details for ${spec.title} (${spec.community}).`)}`

  const downloads = [
    assets.files.has('brochure.pdf') && { title: 'SWK Executive Brochure', sub: 'Official Branded PDF · Layouts & Amenities', href: './assets/brochure.pdf', badge: 'PDF' },
    assets.files.has('payment-plan.pdf') && { title: 'Payment Plan Schedule', sub: 'Milestone Breakdown & 4% DLD Summary', href: './assets/payment-plan.pdf', badge: 'PDF' },
    assets.files.has('presentation.pptx') && { title: 'Client Pitch Presentation', sub: 'Editable 16:9 Executive PowerPoint Deck', href: './assets/presentation.pptx', badge: 'PPTX' },
    assets.files.has('film.mp4') && { title: 'Launch Cinema Film (16:9)', sub: 'Studio Narrated HD Video', href: './assets/film.mp4', badge: 'MP4' },
    assets.files.has('reel.mp4') && { title: 'WhatsApp Vertical Reel (9:16)', sub: 'Mobile Social Reel', href: './assets/reel.mp4', badge: 'REEL' },
  ].filter(Boolean)

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${esc(spec.title)} — SWK Properties Dubai</title>
  <meta name="description" content="${esc(spec.tagline)} · From ${esc(fmtCompact(spec.fromPriceAed))} · ${esc(spec.paymentPlanLabel)} Plan · Handover ${esc(spec.handover)} · SWK Properties LLC (RERA ORN 51517)" />
  <meta property="og:type" content="website" />
  <meta property="og:title" content="${esc(spec.title)} — SWK Properties Dubai" />
  <meta property="og:description" content="${esc(spec.tagline)} · ${esc(spec.paymentPlanLabel)} Plan · Handover ${esc(spec.handover)}" />
  <meta property="og:image" content="${esc(ogImg)}" />
  <meta property="og:url" content="${esc(shareUrl)}" />
  <meta name="twitter:card" content="summary_large_image" />
  <link rel="icon" type="image/png" href="./assets/swk-logo-gold.png" />
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link href="https://fonts.googleapis.com/css2?family=Cormorant+Garamond:wght@600;700&family=Inter:wght@400;500;600;700&family=JetBrains+Mono:wght@500;700&display=swap" rel="stylesheet" />
  <style>
    :root{--navy:#0E1925;--royal:#0C2645;--slate:#162436;--blue:#1273C5;--sky:#60C6F4;--gold:#B5A180;--stone:#F6F4EF;--muted:#5A6B7C;--border:rgba(12,38,69,.1)}
    *{box-sizing:border-box}
    body{margin:0;background:radial-gradient(900px 540px at 50% -80px,rgba(18,115,197,.1),transparent 70%),var(--stone);color:var(--navy);font-family:'Inter',system-ui,sans-serif;padding-bottom:96px;overflow-x:clip}
    .serif{font-family:'Cormorant Garamond',Georgia,serif;letter-spacing:-.015em}
    .mono{font-family:'JetBrains Mono',ui-monospace,monospace;font-variant-numeric:tabular-nums}
    .wrap{width:100%;max-width:500px;margin:0 auto;padding:12px 14px;display:flex;flex-direction:column;gap:16px}
    .nav-wrap{position:sticky;top:10px;z-index:40;max-width:500px;margin:0 auto;padding:10px 14px 0}
    .nav{background:rgba(14,25,37,.9);backdrop-filter:blur(16px);border:1px solid rgba(181,161,128,.28);border-radius:999px;padding:6px 8px 6px 12px;display:flex;align-items:center;gap:6px;box-shadow:0 12px 28px rgba(14,25,37,.22)}
    .nav-pills{display:flex;gap:2px;overflow-x:auto;scrollbar-width:none;flex:1;min-width:0;padding-right:10px;mask-image:linear-gradient(90deg,#000 0,#000 calc(100% - 14px),transparent 100%);-webkit-mask-image:linear-gradient(90deg,#000 0,#000 calc(100% - 14px),transparent 100%)}
    .nav-pills::-webkit-scrollbar{display:none}
    .nav a.pill{color:rgba(255,255,255,.84);text-decoration:none;font-size:11px;font-weight:500;padding:4px 7px;border-radius:999px;white-space:nowrap}
    .nav a.pill:hover{background:rgba(96,198,244,.18);color:#fff}
    .btn{display:inline-flex;align-items:center;justify-content:center;gap:6px;border:none;border-radius:14px;padding:10px 14px;font-size:12.5px;font-weight:600;cursor:pointer;text-decoration:none;transition:opacity .15s}
    .btn:hover{opacity:.92}
    .btn-navy{background:var(--navy);color:#fff}
    .btn-blue{background:var(--blue);color:#fff}
    .btn-wa{background:#059669;color:#fff}
    .btn-gold{background:var(--gold);color:var(--navy)}
    .btn-ghost{background:var(--stone);color:var(--royal);border:1px solid var(--border)}
    .card{background:#fff;border:1px solid var(--border);border-radius:26px;box-shadow:0 10px 32px rgba(14,25,37,.055);overflow:hidden}
    .card-dark{background:linear-gradient(165deg,var(--navy),var(--slate));color:#fff;border:1px solid rgba(181,161,128,.28);border-radius:26px;box-shadow:0 18px 46px rgba(14,25,37,.24);overflow:hidden}
    .pad{padding:20px}
    .eyebrow{font-family:'JetBrains Mono',monospace;font-size:10.5px;font-weight:700;letter-spacing:.14em;text-transform:uppercase;color:var(--blue)}
    .card-dark .eyebrow{color:var(--gold)}
    .hero-media{position:relative;aspect-ratio:4/3;background:var(--navy);overflow:hidden}
    .hero-media img{width:100%;height:100%;object-fit:cover;display:block}
    .hero-scrim{position:absolute;inset:0;background:linear-gradient(180deg,rgba(14,25,37,.55) 0%,rgba(14,25,37,.1) 42%,rgba(14,25,37,.92) 100%)}
    .hero-top{position:absolute;top:14px;left:14px;right:14px;display:flex;justify-content:space-between;align-items:center;gap:8px}
    .badge-dark{background:rgba(14,25,37,.84);backdrop-filter:blur(10px);border:1px solid rgba(181,161,128,.36);border-radius:999px;padding:4px 11px;font-size:10.5px;font-weight:600;color:#fff;letter-spacing:.04em}
    .hero-bot{position:absolute;bottom:14px;left:16px;right:16px;color:#fff}
    .kpis{display:grid;grid-template-columns:repeat(3,1fr);gap:8px}
    .kpi{background:var(--stone);border:1px solid var(--border);border-radius:16px;padding:10px 8px;text-align:center}
    .kpi b{display:block;font-size:14px;color:var(--royal)}
    .kpi span{display:block;font-size:10.5px;font-weight:600;color:var(--blue);margin-top:3px}
    .chips{display:flex;gap:6px;overflow-x:auto;scrollbar-width:none;padding-bottom:2px}
    .chips::-webkit-scrollbar{display:none}
    .chip{border:none;border-radius:999px;padding:7px 13px;font-size:12px;font-weight:600;background:var(--stone);color:var(--royal);cursor:pointer;white-space:nowrap}
    .chip.active{background:var(--navy);color:#fff}
    .unit-card{border:1px solid var(--border);border-radius:18px;padding:14px;background:#fff;display:flex;flex-direction:column;gap:10px}
    .pay-bar{display:flex;height:26px;border-radius:10px;overflow:hidden;border:1px solid rgba(255,255,255,.15)}
    .pay-bar div{display:flex;align-items:center;justify-content:center;font-size:10.5px;font-weight:700;color:var(--navy)}
    .dl-row{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:12px 14px;border-radius:16px;background:rgba(246,244,239,.85);border:1px solid var(--border);text-decoration:none;color:var(--royal)}
    .dl-row:hover{border-color:var(--blue);background:rgba(18,115,197,.08)}
    .dock-wrap{position:fixed;bottom:14px;left:0;right:0;z-index:45;display:flex;justify-content:center;padding:0 14px;pointer-events:none}
    .dock{pointer-events:auto;width:100%;max-width:472px;background:rgba(14,25,37,.94);backdrop-filter:blur(16px);border:1px solid rgba(181,161,128,.34);border-radius:999px;padding:7px 8px;display:flex;gap:6px;box-shadow:0 16px 40px rgba(14,25,37,.35)}
    dialog{width:min(94vw,520px);max-height:90dvh;margin:auto;padding:0;border:1px solid rgba(181,161,128,.35);border-radius:24px;background:var(--navy);color:#fff;overflow:hidden}
    dialog::backdrop{background:rgba(8,15,24,.78);backdrop-filter:blur(8px)}
    .hist{display:flex;align-items:flex-end;gap:5px;height:42px}
    .hist div{flex:1;border-radius:4px 4px 0 0}
    input[type=range]{width:100%;accent-color:var(--blue)}
  </style>
</head>
<body>
  <header class="nav-wrap">
    <nav class="nav" aria-label="Project sections">
      <a href="#top" style="display:flex;align-items:center;padding-right:8px;border-right:1px solid rgba(255,255,255,.15)">
        <img src="./assets/swk-logo-white.png" alt="SWK Properties" style="height:24px;width:auto" />
      </a>
      <div class="nav-pills">
        <a class="pill" href="#units">Units</a>
        <a class="pill" href="#amenities">Amenities</a>
        <a class="pill" href="#films">Films</a>
        <a class="pill" href="#payment">Plan</a>
        <a class="pill" href="#downloads">Kit</a>
        <a class="pill" href="#location">Map</a>
      </div>
      <button type="button" id="openShareBtn" class="btn btn-blue" style="border-radius:999px;padding:6px 12px;font-size:11.5px">Share</button>
    </nav>
  </header>

  <main class="wrap" id="top">
    <!-- Hero -->
    <section class="card">
      <div class="hero-media">
        <img src="${esc(heroImg)}" alt="${esc(spec.title)}" fetchpriority="high" />
        <div class="hero-scrim"></div>
        <div class="hero-top">
          <span class="badge-dark">${esc(spec.statusBadge || spec.badge || 'OFF-PLAN LAUNCH')}</span>
          <span class="badge-dark mono" style="color:var(--gold)">ORN 51517</span>
        </div>
        <div class="hero-bot">
          <div style="font-size:11px;color:var(--sky);font-weight:600;margin-bottom:4px">${esc(spec.developer)} · ${esc(spec.community)}</div>
          <h1 class="serif" style="margin:0;font-size:34px;line-height:1.05">${esc(spec.title)}</h1>
          <p style="margin:6px 0 0;font-size:13px;color:rgba(255,255,255,.84)">${esc(spec.tagline)}</p>
        </div>
      </div>
      <div class="pad" style="display:flex;flex-direction:column;gap:14px">
        <div class="kpis">
          <div class="kpi"><b class="mono">${esc(fmtCompact(spec.fromPriceAed))}</b><span>Starting Price</span></div>
          <div class="kpi"><b class="mono">${esc(spec.paymentPlanLabel)}</b><span>Payment Plan</span></div>
          <div class="kpi"><b class="mono">${esc(spec.handover)}</b><span>Handover</span></div>
        </div>
        <p style="margin:0;font-size:13.5px;line-height:1.6;color:#334155">${esc(spec.description)}</p>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px">
          <a href="#units" class="btn btn-navy">Explore Units</a>
          <a href="${esc(waHref)}" target="_blank" rel="noopener noreferrer" class="btn btn-blue">WhatsApp Desk</a>
        </div>
        ${(spec.dldProof || []).length ? `<div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;padding-top:10px;border-top:1px solid var(--border)">${spec.dldProof.slice(0, 4).map(d => `<div style="background:var(--navy);color:#fff;border-radius:16px;padding:12px;border:1px solid rgba(181,161,128,.25)"><div class="mono" style="font-size:15px;font-weight:700;color:var(--sky)">${esc(d.metric)}</div><div style="font-size:11.5px;font-weight:600;margin-top:3px">${esc(d.label)}</div><div style="font-size:10px;color:rgba(255,255,255,.65);margin-top:2px">${esc(d.sub)}</div></div>`).join('')}</div>` : ''}
      </div>
    </section>

    <!-- Unit Finder -->
    <section class="card" id="units">
      <div class="pad" style="display:flex;flex-direction:column;gap:14px">
        <div>
          <div class="eyebrow">INTERACTIVE UNIT FINDER</div>
          <h2 class="serif" style="margin:4px 0 0;font-size:28px;color:var(--royal)">Residences &amp; Floor Plans</h2>
        </div>
        <div id="unitCats" class="chips"></div>
        <div id="budgetBox" style="background:var(--stone);border-radius:16px;padding:12px;display:none">
          <div style="display:flex;justify-content:space-between;font-size:12px;font-weight:600;margin-bottom:8px">
            <span>Max Budget Filter</span><span id="budgetVal" class="mono" style="color:var(--blue)"></span>
          </div>
          <div id="hist" class="hist"></div>
          <input id="budgetRange" type="range" aria-label="Maximum budget" />
        </div>
        <div id="unitList" style="display:flex;flex-direction:column;gap:10px"></div>
      </div>
    </section>

    <!-- Amenities -->
    <section class="card" id="amenities">
      <div class="pad" style="display:flex;flex-direction:column;gap:12px">
        <div style="display:flex;justify-content:space-between;align-items:center">
          <div>
            <div class="eyebrow">LIFESTYLE &amp; AMENITIES</div>
            <h2 class="serif" style="margin:4px 0 0;font-size:27px;color:var(--royal)">Curated Everyday Living</h2>
          </div>
          <span id="favCount" class="mono" style="font-size:11px;font-weight:700;color:var(--blue)"></span>
        </div>
        <div id="amenTabs" class="chips"></div>
        <div id="amenPills" style="display:flex;flex-wrap:wrap;gap:7px"></div>
        <a id="favWaBtn" href="#" target="_blank" rel="noopener noreferrer" class="btn btn-blue" style="display:none">Ask Advisor About Shortlisted Features</a>
      </div>
    </section>

    <!-- Gallery -->
    <section class="card" id="gallery">
      <div class="pad" style="display:flex;flex-direction:column;gap:12px">
        <div style="display:flex;justify-content:space-between;align-items:center">
          <div><div class="eyebrow">ARCHITECTURAL GALLERY</div><h2 class="serif" style="margin:4px 0 0;font-size:26px;color:var(--royal)">Visual Perspective</h2></div>
          <span id="galCounter" class="mono" style="background:var(--navy);color:var(--gold);padding:4px 10px;border-radius:999px;font-size:11px">01 / 01</span>
        </div>
        <div style="position:relative;aspect-ratio:16/10;border-radius:18px;overflow:hidden;background:var(--navy)">
          <img id="galMain" src="${esc(heroImg)}" alt="${esc(spec.title)}" loading="lazy" style="width:100%;height:100%;object-fit:cover" />
        </div>
        <div id="galThumbs" class="chips"></div>
      </div>
    </section>

    <!-- Films -->
    <section class="card-dark" id="films">
      <div class="pad" style="display:flex;flex-direction:column;gap:12px">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px">
          <div>
            <div class="eyebrow">STUDIO NARRATED LAUNCH FILM</div>
            <h2 class="serif" style="margin:4px 0 0;font-size:27px;color:#fff">Watch ${esc(spec.shortName)}</h2>
          </div>
          <div id="filmSwitcher" style="display:flex;gap:4px"></div>
        </div>
        <div id="filmStage"></div>
      </div>
    </section>

    <!-- Payment Calculator -->
    <section class="card-dark" id="payment">
      <div class="pad" style="display:flex;flex-direction:column;gap:14px">
        <div style="display:flex;justify-content:space-between;align-items:center">
          <div><div class="eyebrow">PAYMENT CALCULATOR</div><h2 class="serif" style="margin:4px 0 0;font-size:27px;color:#fff">${esc(spec.paymentPlanLabel)} Payment Plan</h2></div>
          <span class="mono" style="color:var(--gold);font-size:11.5px;font-weight:700">${esc(spec.handover)}</span>
        </div>
        <div id="payBar" class="pay-bar"></div>
        <select id="calcSelect" aria-label="Estimate for unit" style="width:100%;border-radius:12px;background:var(--navy);border:1px solid rgba(255,255,255,.22);color:#fff;padding:10px 12px;font-size:12.5px"></select>
        <div id="calcRows" style="border-radius:16px;overflow:hidden;border:1px solid rgba(255,255,255,.14)"></div>
      </div>
    </section>

    <!-- Executive Downloads Vault -->
    <section class="card" id="downloads">
      <div class="pad" style="display:flex;flex-direction:column;gap:10px">
        <div><div class="eyebrow">EXECUTIVE DOWNLOADS VAULT</div><h2 class="serif" style="margin:4px 0 0;font-size:27px;color:var(--royal)">Brochure, PPT &amp; Payment Kit</h2></div>
        ${downloads.map(d => `<a class="dl-row" href="${esc(d.href)}" target="_blank" rel="noopener noreferrer"><div><div style="font-size:13px;font-weight:700">${esc(d.title)}</div><div style="font-size:11px;color:var(--muted)">${esc(d.sub)}</div></div><span class="mono" style="font-size:10.5px;font-weight:700;padding:4px 10px;border-radius:999px;background:#fff;border:1px solid var(--border)">${esc(d.badge)}</span></a>`).join('')}
      </div>
    </section>

    <!-- Location -->
    <section class="card" id="location">
      <div class="pad" style="display:flex;flex-direction:column;gap:12px">
        <div><div class="eyebrow">CONNECTIVITY</div><h2 class="serif" style="margin:4px 0 0;font-size:27px;color:var(--royal)">${esc(spec.community)}, ${esc(spec.emirate || 'Dubai')}</h2></div>
        <p style="margin:0;font-size:12.5px;color:#334155;line-height:1.6">${esc(spec.locationSummary || '')}</p>
        <div id="destList" style="display:flex;flex-direction:column;gap:8px"></div>
      </div>
    </section>

    <!-- EOI & SWK Footer -->
    <section class="card-dark" id="enquire">
      <div class="pad" style="display:flex;flex-direction:column;gap:12px">
        <div class="eyebrow">EXPRESSION OF INTEREST (EOI)</div>
        <h2 class="serif" style="margin:0;font-size:28px;color:#fff">${esc(spec.eoi?.headline || 'Reserve Priority Allocation')}</h2>
        <p style="margin:0;font-size:12.5px;color:rgba(255,255,255,.78)">${esc(spec.eoi?.priorityNote || '')}</p>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px">
          ${(spec.eoi?.tiers || []).map(t => `<div style="background:rgba(255,255,255,.06);border:1px solid rgba(181,161,128,.3);border-radius:14px;padding:10px"><div style="font-size:10.5px;color:rgba(255,255,255,.7)">${esc(t.label)}</div><div class="mono" style="font-size:13.5px;font-weight:700;color:var(--sky);margin-top:3px">${esc(t.amount)}</div></div>`).join('')}
        </div>
        <a href="${esc(waHref)}" target="_blank" rel="noopener noreferrer" class="btn btn-wa" style="padding:13px">Submit EOI via SWK WhatsApp Desk</a>
        <div style="padding-top:12px;border-top:1px solid rgba(255,255,255,.12);display:flex;align-items:center;justify-content:space-between;gap:10px">
          <img src="./assets/swk-logo-gold.png" alt="SWK Properties" style="height:28px;width:auto" />
          <div style="text-align:right;font-size:10.5px;color:var(--gold)">
            <div>SWK Properties LLC · RERA ORN 51517</div>
            <div>+971 55 155 4680 · info@swkpropertiesuae.com</div>
          </div>
        </div>
      </div>
    </section>
  </main>

  <div class="dock-wrap">
    <div class="dock">
      <a class="btn btn-wa" style="flex:1;border-radius:999px" href="${esc(waHref)}" target="_blank" rel="noopener noreferrer">WhatsApp</a>
      <a class="btn" style="border-radius:999px;background:rgba(255,255,255,.12);color:#fff" href="tel:+971551554680">Call</a>
      <button type="button" id="dockShareBtn" class="btn btn-blue" style="flex:1;border-radius:999px">Share Broadcast</button>
    </div>
  </div>

  <!-- Floor Plan Lightbox Dialog (Modern Web Guidance closedby="any" + Safari fallback) -->
  <dialog id="fpDialog" closedby="any" aria-labelledby="fpDlgTitle">
    <div style="display:flex;justify-content:space-between;align-items:center;padding:14px 18px;border-bottom:1px solid rgba(255,255,255,.12)">
      <strong id="fpDlgTitle" class="serif" style="font-size:20px">Floor Plan</strong>
      <button type="button" onclick="this.closest('dialog').close()" class="btn" style="background:rgba(255,255,255,.15);color:#fff;padding:6px 12px">Close</button>
    </div>
    <div id="fpDlgBody" style="padding:16px"></div>
  </dialog>

  <!-- Share WhatsApp Broadcast Dialog -->
  <dialog id="shareDialog" closedby="any" aria-labelledby="shareDlgTitle">
    <div style="display:flex;justify-content:space-between;align-items:center;padding:14px 18px;border-bottom:1px solid rgba(255,255,255,.12)">
      <strong id="shareDlgTitle" class="serif" style="font-size:20px">WhatsApp Broadcast</strong>
      <button type="button" onclick="this.closest('dialog').close()" class="btn" style="background:rgba(255,255,255,.15);color:#fff;padding:6px 12px">Close</button>
    </div>
    <div style="padding:16px;display:flex;flex-direction:column;gap:12px">
      <pre id="waPre" style="margin:0;white-space:pre-wrap;font-family:inherit;font-size:12px;line-height:1.55;background:var(--slate);border:1px solid rgba(181,161,128,.3);border-radius:14px;padding:12px;max-height:42dvh;overflow:auto"></pre>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px">
        <button type="button" id="copyWaBtn" class="btn btn-blue">Copy Broadcast</button>
        <a id="sendWaBtn" class="btn btn-wa" target="_blank" rel="noopener noreferrer">Send on WhatsApp</a>
      </div>
    </div>
  </dialog>

  <script>
    const D = ${safeJson};
    const escH = s => String(s ?? '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;');
    const safeAsset = u => (typeof u === 'string' && u.startsWith('./assets/') && /^[a-zA-Z0-9._-]+$/.test(u.slice(9))) ? u : '';
    const fmt = n => n ? 'AED ' + Math.round(n).toLocaleString('en-US') : 'On Request';
    const setupBackdrop = dlg => {
      if (!('closedBy' in HTMLDialogElement.prototype)) {
        dlg.addEventListener('click', e => {
          if (e.target !== dlg) return;
          const r = dlg.getBoundingClientRect();
          if (e.clientY < r.top || e.clientY > r.bottom || e.clientX < r.left || e.clientX > r.right) dlg.close();
        });
      }
    };
    const fpDlg = document.getElementById('fpDialog'); setupBackdrop(fpDlg);
    const shareDlg = document.getElementById('shareDialog'); setupBackdrop(shareDlg);
    document.getElementById('waPre').textContent = D.waMessage;
    document.getElementById('sendWaBtn').href = 'https://wa.me/?text=' + encodeURIComponent(D.waMessage);
    document.getElementById('copyWaBtn').onclick = () => navigator.clipboard?.writeText(D.waMessage).then(() => { document.getElementById('copyWaBtn').textContent = 'Copied!'; setTimeout(() => document.getElementById('copyWaBtn').textContent = 'Copy Broadcast', 1800); }).catch(() => {});
    const openShare = () => shareDlg.showModal();
    document.getElementById('openShareBtn').onclick = openShare;
    document.getElementById('dockShareBtn').onclick = openShare;

    // Unit Finder
    const cats = ['all', ...new Set(D.units.map(u => u.category))];
    const catLabels = { all: 'All', studio: 'Studio', '1': '1 BR', '2': '2 BR', '3+': '3+ BR', ph: 'Penthouse', villa: 'Villa', retail: 'Retail' };
    let activeCat = 'all';
    const priced = D.units.map(u => u.priceAed).filter(Boolean);
    const minP = priced.length ? Math.min(...priced) : 0, maxP = priced.length ? Math.max(...priced) : 0;
    let capP = maxP;
    if (maxP > minP) {
      document.getElementById('budgetBox').style.display = 'block';
      const rng = document.getElementById('budgetRange');
      rng.min = minP; rng.max = maxP; rng.step = 10000; rng.value = maxP;
      rng.oninput = () => { capP = Number(rng.value); renderUnits(); };
    }
    function renderUnits() {
      document.getElementById('unitCats').innerHTML = cats.map(c => '<button type="button" class="chip'+(c===activeCat?' active':'')+'" aria-pressed="'+(c===activeCat?'true':'false')+'" data-c="'+escH(c)+'">'+escH(catLabels[c]||c)+'</button>').join('');
      document.querySelectorAll('#unitCats button').forEach(b => b.onclick = () => { activeCat = b.dataset.c; renderUnits(); });
      if (maxP > minP) {
        document.getElementById('budgetVal').textContent = 'Up to ' + fmt(capP);
        const bins = 8, cnt = Array(bins).fill(0);
        priced.forEach(p => cnt[Math.min(bins - 1, Math.floor(((p - minP) / (maxP - minP)) * bins))]++);
        const pk = Math.max(...cnt, 1);
        document.getElementById('hist').innerHTML = cnt.map((v, i) => '<div style="height:'+Math.max(18,Math.round(v/pk*100))+'%;background:'+((minP+(i+1)/bins*(maxP-minP))<=capP+(maxP-minP)/bins?'#1273C5':'rgba(12,38,69,.15)')+'"></div>').join('');
      }
      const list = D.units.filter(u => (activeCat === 'all' || u.category === activeCat) && (!u.priceAed || maxP <= minP || u.priceAed <= capP));
      document.getElementById('unitList').innerHTML = list.map((u, idx) => {
        const sz = u.areaMinSqft ? (u.areaMaxSqft && u.areaMaxSqft !== u.areaMinSqft ? u.areaMinSqft+'–'+u.areaMaxSqft+' sq ft' : u.areaMinSqft+' sq ft') : '';
        const fpUrl = safeAsset(u.floorPlan);
        return '<div class="unit-card"><div style="display:flex;justify-content:space-between;gap:10px"><div><strong style="color:#0C2645">'+escH(u.title)+'</strong><div style="font-size:11.5px;color:#5A6B7C;margin-top:2px">'+escH(u.view||u.subtitle||'')+'</div></div><strong class="mono" style="white-space:nowrap">'+escH(fmt(u.priceAed))+'</strong></div>'+(sz?'<div class="mono" style="font-size:11px;color:#5A6B7C">'+escH(sz)+'</div>':'')+(fpUrl?'<button type="button" class="btn btn-navy fp-btn" data-idx="'+idx+'">View Floor Plan</button>':'')+'</div>';
      }).join('');
      document.querySelectorAll('.fp-btn').forEach(b => b.onclick = () => {
        const u = list[Number(b.dataset.idx)];
        const fpUrl = u && safeAsset(u.floorPlan);
        if (!u || !fpUrl) return;
        document.getElementById('fpDlgTitle').textContent = u.title;
        const body = document.getElementById('fpDlgBody');
        body.innerHTML = '';
        const im = document.createElement('img');
        im.src = fpUrl;
        im.alt = u.title + ' floor plan';
        im.style.cssText = 'width:100%;height:auto;border-radius:14px;background:#fff;display:block';
        body.appendChild(im);
        fpDlg.showModal();
      });
    }
    renderUnits();

    // Amenities Shortlist
    const favs = new Set();
    let activeAmen = D.amenityGroups[0]?.key || '';
    function renderAmen() {
      document.getElementById('amenTabs').innerHTML = D.amenityGroups.map(g => '<button type="button" class="chip'+(g.key===activeAmen?' active':'')+'" aria-pressed="'+(g.key===activeAmen?'true':'false')+'" data-k="'+escH(g.key)+'">'+escH(g.label)+'</button>').join('');
      document.querySelectorAll('#amenTabs button').forEach(b => b.onclick = () => { activeAmen = b.dataset.k; renderAmen(); });
      const grp = D.amenityGroups.find(g => g.key === activeAmen) || D.amenityGroups[0];
      const items = grp?.items || [];
      document.getElementById('amenPills').innerHTML = items.map((it, idx) => '<button type="button" class="chip'+(favs.has(it)?' active':'')+'" aria-pressed="'+(favs.has(it)?'true':'false')+'" data-idx="'+idx+'">'+(favs.has(it)?'✓ ':'+ ')+escH(it)+'</button>').join('');
      document.querySelectorAll('#amenPills button').forEach(b => b.onclick = () => { const it = items[Number(b.dataset.idx)]; if (!it) return; favs.has(it) ? favs.delete(it) : favs.add(it); renderAmen(); });
      document.getElementById('favCount').textContent = favs.size ? favs.size + ' saved' : '';
      const fBtn = document.getElementById('favWaBtn');
      if (favs.size) { fBtn.style.display = 'inline-flex'; fBtn.href = 'https://wa.me/971551554680?text=' + encodeURIComponent('Hi SWK Properties, I shortlisted these features at ' + D.title + ': ' + [...favs].join(', ')); }
      else fBtn.style.display = 'none';
    }
    renderAmen();

    // Gallery (accessible focusable buttons)
    let gIdx = 0;
    function renderGal() {
      if (!D.photos.length) return;
      const cur = safeAsset(D.photos[gIdx]?.url);
      if (cur) document.getElementById('galMain').src = cur;
      document.getElementById('galCounter').textContent = String(gIdx+1).padStart(2,'0') + ' / ' + String(D.photos.length).padStart(2,'0');
      document.getElementById('galThumbs').innerHTML = D.photos.map((p, i) => {
        const u = safeAsset(p.url);
        return u ? '<button type="button" data-i="'+i+'" aria-label="View image '+(i+1)+'" style="padding:0;background:none;border:2px solid '+(i===gIdx?'#1273C5':'transparent')+';border-radius:10px;overflow:hidden;cursor:pointer;flex-shrink:0;opacity:'+(i===gIdx?1:.65)+'"><img src="'+escH(u)+'" alt="" loading="lazy" style="width:60px;height:44px;object-fit:cover;display:block" /></button>' : '';
      }).join('');
      document.querySelectorAll('#galThumbs button').forEach(btn => btn.onclick = () => { gIdx = Number(btn.dataset.i); renderGal(); });
    }
    renderGal();

    // Films
    let filmMode = D.film ? 'film' : 'reel';
    function renderFilm() {
      const sw = document.getElementById('filmSwitcher');
      if (D.film && D.reel) {
        sw.innerHTML = '<button type="button" class="chip'+(filmMode==='film'?' active':'')+'" id="m16">16:9</button><button type="button" class="chip'+(filmMode==='reel'?' active':'')+'" id="m9">9:16</button>';
        document.getElementById('m16').onclick = () => { filmMode='film'; renderFilm(); };
        document.getElementById('m9').onclick = () => { filmMode='reel'; renderFilm(); };
      }
      const src = safeAsset(filmMode === 'reel' && D.reel ? D.reel : D.film);
      const fallbackImg = safeAsset(D.photos[0]?.url);
      document.getElementById('filmStage').innerHTML = src
        ? '<video src="'+escH(src)+'" controls playsinline preload="metadata" style="width:100%;border-radius:16px;background:#000;'+(filmMode==='reel'?'max-width:290px;display:block;margin:0 auto':'')+'"></video>'
        : (fallbackImg ? '<img src="'+escH(fallbackImg)+'" alt="" style="width:100%;border-radius:16px" />' : '');
    }
    renderFilm();

    // Payment Calculator
    const colors = { book:'#B5A180', mid:'#1273C5', hand:'#60C6F4', after:'#34D399' };
    document.getElementById('payBar').innerHTML = D.milestones.map(m => '<div style="width:'+Number(m.pct)+'%;background:'+(colors[m.phase]||'#1273C5')+'">'+(Number(m.pct)>=8?Number(m.pct)+'%':'')+'</div>').join('');
    const sel = document.getElementById('calcSelect');
    const calcUnits = D.units.filter(u => u.priceAed);
    sel.innerHTML = (calcUnits.length ? calcUnits : [{ title: D.shortName, priceAed: D.fromPriceAed || 1000000 }]).map(u => '<option value="'+Number(u.priceAed)+'">'+escH(u.title)+' — '+escH(fmt(u.priceAed))+'</option>').join('');
    function renderCalc() {
      const p = Number(sel.value) || D.fromPriceAed || 1000000;
      const feePct = /abu\\s*dhabi/i.test(D.emirate || '') ? 2 : 4;
      const feeLabel = feePct === 2 ? 'ADM Registration' : 'DLD Registration';
      const dld = Math.round(p * (feePct / 100));
      document.getElementById('calcRows').innerHTML =
        D.milestones.map(m => '<div style="display:flex;justify-content:space-between;padding:10px 14px;border-bottom:1px solid rgba(255,255,255,.1);font-size:12px"><span><strong class="mono" style="color:'+(colors[m.phase]||'#60C6F4')+'">'+Number(m.pct)+'%</strong> '+escH(m.label)+'</span><strong class="mono">'+escH(fmt(p*Number(m.pct)/100))+'</strong></div>').join('') +
        '<div style="display:flex;justify-content:space-between;padding:10px 14px;border-bottom:1px solid rgba(255,255,255,.1);font-size:12px;color:#B5A180"><span>+ '+feePct+'% '+escH(feeLabel)+'</span><strong class="mono">'+escH(fmt(dld))+'</strong></div>' +
        '<div style="display:flex;justify-content:space-between;padding:12px 14px;background:rgba(18,115,197,.25);font-size:13px;font-weight:700"><span>Total Purchase + '+escH(feePct===2?'ADM':'DLD')+'</span><span class="mono" style="color:#60C6F4">'+escH(fmt(p+dld))+'</span></div>';
    }
    sel.onchange = renderCalc; renderCalc();

    // Destinations
    const maxM = Math.max(...D.destinations.map(d => Number(d.mins) || 0), 30);
    document.getElementById('destList').innerHTML = D.destinations.slice().sort((a,b)=>a.mins-b.mins).map(d => '<div><div style="display:flex;justify-content:space-between;font-size:12px;margin-bottom:4px"><span style="font-weight:500">'+escH(d.name)+'</span><strong class="mono" style="color:#1273C5">'+Number(d.mins)+' min</strong></div><div style="height:6px;background:rgba(12,38,69,.08);border-radius:999px;overflow:hidden"><div style="height:100%;width:'+Math.max(10,Math.round(Number(d.mins)/maxM*100))+'%;background:linear-gradient(90deg,#1273C5,#60C6F4)"></div></div></div>').join('');
  </script>
</body>
</html>`
}

export function exportStandalone({ slug, specPath, outDir, publicUrl }) {
  if (slug && !/^[a-z0-9-]+$/.test(slug)) {
    throw new Error(`Invalid slug "${slug}" — must match /^[a-z0-9-]+$/`)
  }
  const resolvedSpec =
    specPath ||
    (slug === 'kyomi-by-anax'
      ? path.join(__dirname, 'kyomi-spec.json')
      : path.join(__dirname, 'specs', `${slug}.json`))
  if (!fs.existsSync(resolvedSpec)) {
    throw new Error(`Spec file not found for slug "${slug}": ${resolvedSpec}`)
  }
  const spec = JSON.parse(fs.readFileSync(resolvedSpec, 'utf8'))
  if (!spec.slug || !/^[a-z0-9-]+$/.test(String(spec.slug))) {
    throw new Error(`Invalid spec.slug "${spec.slug}" in ${resolvedSpec}`)
  }
  const mediaDir = path.join(REPO_ROOT, 'public/media/launches', spec.slug)
  const targetDir = outDir ? path.resolve(outDir) : path.join(REPO_ROOT, 'exports', spec.slug)
  const assetsDir = path.join(targetDir, 'assets')
  fs.mkdirSync(assetsDir, { recursive: true })

  const files = new Set()
  if (fs.existsSync(mediaDir)) {
    for (const f of fs.readdirSync(mediaDir)) {
      const src = path.join(mediaDir, f)
      if (fs.statSync(src).isFile()) {
        fs.copyFileSync(src, path.join(assetsDir, f))
        files.add(f)
      }
    }
  }
  for (const logo of ['swk-logo-white.png', 'swk-logo-gold.png']) {
    const src = path.join(REPO_ROOT, 'public/brand', logo)
    if (fs.existsSync(src)) {
      fs.copyFileSync(src, path.join(assetsDir, logo))
      files.add(logo)
    }
  }

  const shareUrl = (publicUrl || `https://${spec.slug}.netlify.app`).replace(/\/$/, '')
  const waMessage = buildWhatsAppBroadcast(spec, shareUrl)
  const heroFile = spec.brochureRenders?.find(r => files.has(r.file))?.file || [...files].find(f => f.endsWith('.webp')) || 'og.jpg'

  fs.writeFileSync(path.join(targetDir, 'index.html'), buildStandaloneHtml(spec, { files, heroFile }, shareUrl, waMessage), 'utf8')
  fs.writeFileSync(path.join(targetDir, 'whatsapp-message.txt'), waMessage + '\n', 'utf8')
  fs.writeFileSync(
    path.join(targetDir, '_headers'),
    `/*\n  X-Frame-Options: DENY\n  X-Content-Type-Options: nosniff\n  Referrer-Policy: strict-origin-when-cross-origin\n\n/assets/*\n  Cache-Control: public, max-age=31536000, immutable\n`,
    'utf8',
  )
  fs.writeFileSync(
    path.join(targetDir, 'netlify.toml'),
    `[build]\n  publish = "."\n\n[[redirects]]\n  from = "/*"\n  to = "/index.html"\n  status = 200\n`,
    'utf8',
  )

  return { targetDir, filesCount: files.size, shareUrl }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2)
  const argOf = flag => {
    const i = args.indexOf(flag)
    return i >= 0 ? args[i + 1] : undefined
  }
  if (args.includes('--all')) {
    const slugs = ['kyomi-by-anax']
    const specsDir = path.join(__dirname, 'specs')
    if (fs.existsSync(specsDir)) {
      for (const f of fs.readdirSync(specsDir).sort()) {
        if (f.endsWith('.json')) slugs.push(f.replace(/\.json$/, ''))
      }
    }
    for (const s of slugs) {
      const r = exportStandalone({ slug: s })
      console.log(`exported ${s} -> ${r.targetDir} (${r.filesCount} assets)`)
    }
  } else {
    const slug = argOf('--slug') || 'kyomi-by-anax'
    const r = exportStandalone({ slug, specPath: argOf('--spec'), outDir: argOf('--out'), publicUrl: argOf('--url') })
    console.log(`exported ${slug} -> ${r.targetDir} (${r.filesCount} assets)`)
  }
}
