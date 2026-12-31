#!/usr/bin/env python3
"""
Builds a world-class 10-page A4 Landscape SWK Properties Executive Brochure PDF
styled strictly in SWK Properties 2026-2027 Corporate Brand Identity:
  #0E1925 Deep Architectural Navy | #0C2645 Royal Navy | #1273C5 SWK Cerulean
  #60C6F4 Luminous Sky | #B5A180 Champagne Rule | #F6F4EF Warm Stone | #FFFFFF Pure White
  Cormorant Garamond (Display) · Manrope/Geist (UI/Body) · JetBrains Mono (Figures & RERA)
"""
import argparse, base64, html, json, os, subprocess, tempfile
import segno

from build_brochure_helpers import data_uri, img_uri, REPO_ROOT
e = html.escape


def font_face_css() -> str:
    faces = [
        ("SWKSerif", "400", "node_modules/@fontsource/cormorant-garamond/files/cormorant-garamond-latin-400-normal.woff2"),
        ("SWKSerif", "600", "node_modules/@fontsource/cormorant-garamond/files/cormorant-garamond-latin-600-normal.woff2"),
        ("SWKSerif", "700", "node_modules/@fontsource/cormorant-garamond/files/cormorant-garamond-latin-700-normal.woff2"),
        ("SWKSans", "400", "node_modules/@fontsource-variable/geist/files/geist-latin-wght-normal.woff2"),
        ("SWKSans", "600", "node_modules/@fontsource-variable/geist/files/geist-latin-wght-normal.woff2"),
        ("SWKMono", "500", "node_modules/@fontsource-variable/jetbrains-mono/files/jetbrains-mono-latin-wght-normal.woff2"),
    ]
    out = []
    for fam, wt, rel in faces:
        p = os.path.join(REPO_ROOT, rel)
        if os.path.exists(p):
            out.append(f"@font-face{{font-family:'{fam}';font-weight:{wt};src:url('{data_uri(p,'font/woff2')}') format('woff2');}}")
    return "\n".join(out)


def fmt_aed(n) -> str:
    return f"AED {int(round(n)):,}" if n else "On Request"


def build_html(spec: dict, media_dir: str, share_url: str) -> str:
    logo_gold = data_uri(os.path.join(REPO_ROOT, "public/brand/swk-logo-gold.png"), "image/png")
    logo_light = data_uri(os.path.join(REPO_ROOT, "public/brand/swk-full-logo-light.png"), "image/png")
    emblem_white = data_uri(os.path.join(REPO_ROOT, "public/brand/mono/swk-icon-mono-white.svg"), "image/svg+xml")
    qr_svg = segno.make(share_url, error="m").svg_inline(scale=1, border=1, dark="#0E1925", omitsize=True)

    renders = [r["file"] for r in spec.get("brochureRenders", []) if os.path.exists(os.path.join(media_dir, r["file"]))]
    r_uri = lambda idx: img_uri(media_dir, renders[idx % len(renders)]) if renders else ""
    plans = [u for u in spec.get("floorplanPages", []) if os.path.exists(os.path.join(media_dir, u["file"]))]

    # Summarize unit categories for clean pricing table
    cat_order = [("studio", "Studio"), ("1", "1-Bedroom"), ("2", "2-Bedroom"), ("3+", "3+ Bedroom"), ("ph", "Penthouse"), ("villa", "Villa / Townhouse"), ("retail", "Retail")]
    summary_rows = []
    for ck, clabel in cat_order:
        items = [u for u in spec.get("floorplanPages", []) if u.get("category") == ck]
        if not items:
            continue
        mins = [u["areaMinSqft"] for u in items if u.get("areaMinSqft")]
        maxs = [u["areaMaxSqft"] or u.get("areaMinSqft") for u in items if u.get("areaMinSqft")]
        prices = [u["priceAed"] for u in items if u.get("priceAed")]
        cnt = sum(u.get("unitsCount") or 1 for u in items)
        sz = f"{min(mins):,} – {max(maxs):,} sq.ft." if mins and min(mins) != max(maxs) else (f"{min(mins):,} sq.ft." if mins else "TBA")
        summary_rows.append((clabel, sz, cnt, min(prices) if prices else None))

    priced_cats = [r for r in summary_rows if r[3]]
    milestones = spec.get("milestones", [])
    bar_colors = {"book": "#0E1925", "mid": "#1273C5", "hand": "#B5A180", "after": "#60C6F4"}

    def footer(pg: int, dark: bool = False) -> str:
        col = "rgba(255,255,255,.58)" if dark else "#64748B"
        line = "rgba(181,161,128,.28)" if dark else "rgba(14,25,37,.1)"
        return (
            f'<div class="pg-foot" style="color:{col};border-top:1px solid {line}">'
            f'<span>SWK PROPERTIES LLC · RERA ORN 51517 · DET LIC 1511391</span>'
            f'<span>{e(spec["title"].upper())} · PAGE {pg:02d}</span></div>'
        )

    pages = []

    # PAGE 1: Full-Bleed Executive Cover
    from_txt = fmt_aed(spec.get("fromPriceAed"))
    pages.append(f'''
    <section class="pg dark">
      <img class="bg-img" src="{r_uri(0)}" />
      <div class="cover-scrim"></div>
      <div class="cover-top">
        <img src="{logo_gold}" style="height:15mm;width:auto" />
        <div class="mono-pill">PRIVATE CLIENT EDITION · RERA ORN 51517</div>
      </div>
      <div class="cover-bottom">
        <div class="eyebrow" style="color:#B5A180">{e(spec["developer"].upper())} · {e(spec["community"].upper())}, {e(spec["emirate"].upper())}</div>
        <h1>{e(spec["shortName"])}</h1>
        <p class="cover-lead">{e(spec["tagline"])}</p>
        <div class="cover-stats">
          <div><span>STARTING FROM</span><strong>{e(from_txt)}</strong></div>
          <div><span>PAYMENT PLAN</span><strong>{e(spec["paymentPlanLabel"])}</strong></div>
          <div><span>HANDOVER</span><strong>{e(spec["handover"])}</strong></div>
          <div><span>CONFIGURATION</span><strong>{e(spec.get("configuration") or spec.get("totalUnitsLabel") or "Freehold")}</strong></div>
        </div>
      </div>
    </section>''')

    # PAGE 2: Architectural Overview & Project Particulars
    specs_list = [
        ("Project Name", spec["title"]),
        ("Master Developer", spec["developer"]),
        ("Location", f"{spec['community']}, {spec['emirate']}"),
        ("Configuration", spec.get("configuration") or "Contemporary Residential"),
        ("Total Inventory", spec.get("totalUnitsLabel") or f"{spec.get('totalUnits','Boutique')} Units"),
        ("Ownership", spec.get("tenure") or "Freehold"),
        ("Payment Structure", spec["paymentPlanLabel"]),
        ("Estimated Handover", spec["handover"]),
    ]
    if spec.get("dldProjectNo"):
        specs_list.append(("DLD Project Registry", f"Project #{spec['dldProjectNo']}"))

    pages.append(f'''
    <section class="pg stone">
      <div class="split-45">
        <div class="media-col"><img src="{r_uri(1)}" /></div>
        <div class="content-col">
          <div class="head-bar"><span class="eyebrow">01 · THE RESIDENCES</span><img src="{logo_light}" style="height:8.5mm;width:auto" /></div>
          <h2>Architectural Vision &amp; Key Particulars</h2>
          <p class="body-p">{e(spec["description"])}</p>
          <table class="spec-tbl">
            {''.join(f'<tr><td class="k">{e(k)}</td><td class="v mono">{e(str(v))}</td></tr>' for k,v in specs_list)}
          </table>
          <div class="proof-strip">
            {''.join(f'<div class="proof-box"><div class="mono big">{e(p["metric"])}</div><div class="lbl">{e(p["label"])}</div></div>' for p in spec.get("dldProof", [])[:4])}
          </div>
        </div>
      </div>
      {footer(2)}
    </section>''')

    # PAGE 3: Residences Mix & Launch Pricing
    pages.append(f'''
    <section class="pg white">
      <div class="split-62">
        <div class="content-col">
          <div class="head-bar"><span class="eyebrow">02 · RESIDENCES &amp; PRICING</span><img src="{logo_light}" style="height:8.5mm;width:auto" /></div>
          <h2>Unit Mix &amp; Launch Guide</h2>
          <p class="body-p">{e(spec.get("pricingDisclosure") or "Direct developer allocation with 0% primary buyer commission.")}</p>
          <table class="data-tbl">
            <thead><tr><th>Residence Type</th><th>Size Range</th><th>Units</th><th>Starting Guide</th></tr></thead>
            <tbody>
              {''.join(f'<tr><td class="serif-cell">{e(r[0])}</td><td class="mono">{e(r[1])}</td><td class="mono">{r[2]}</td><td class="mono accent">{e(fmt_aed(r[3]))}</td></tr>' for r in summary_rows)}
            </tbody>
          </table>
          <div class="highlights-box">
            <div class="eyebrow" style="margin-bottom:3mm">SIGNATURE HIGHLIGHTS</div>
            <div class="chip-grid">
              {''.join(f'<span class="chip">◆ {e(h)}</span>' for h in spec.get("highlights", [])[:6])}
            </div>
          </div>
        </div>
        <div class="media-col"><img src="{r_uri(8)}" /></div>
      </div>
      {footer(3)}
    </section>''')

    # PAGES 4 & 5: Curated Official Architectural Floor Plans (up to 6 across 2 pages)
    featured_plans = [p for p in plans if p.get("category") != "retail"][:6]
    for p_idx, chunk_start in enumerate(range(0, max(1, len(featured_plans)), 3)):
        chunk = featured_plans[chunk_start:chunk_start + 3]
        if not chunk:
            break
        pg_num = 4 + p_idx
        cards = []
        for u in chunk:
            sz = f"{u['areaMinSqft']:,}–{u['areaMaxSqft']:,} sq.ft." if u.get("areaMaxSqft") and u["areaMaxSqft"] != u["areaMinSqft"] else f"{u.get('areaMinSqft', 0):,} sq.ft."
            cards.append(
                f'<div class="fp-card">'
                f'<div class="fp-img"><img src="{img_uri(media_dir, u["file"])}" /></div>'
                f'<div class="fp-meta"><div class="fp-title">{e(u["title"])}</div>'
                f'<div class="fp-sub">{e(u.get("view") or "")} · {e(u.get("levels") or "")}</div>'
                f'<div class="fp-row"><span class="mono">{e(sz)}</span><span class="mono accent">{e(fmt_aed(u.get("priceAed")))}</span></div></div></div>'
            )
        pages.append(f'''
        <section class="pg stone">
          <div class="pad-wrap">
            <div class="head-bar"><span class="eyebrow">03 · ARCHITECTURAL FLOOR PLANS</span><img src="{logo_light}" style="height:8.5mm;width:auto" /></div>
            <h2>Thoughtful Spatial Design &amp; Deep Balconies</h2>
            <div class="fp-grid">{''.join(cards)}</div>
            <p class="fine-note">Architectural layouts sourced from official developer documentation. All measurements are approximate; confirm exact unit schedule prior to reservation.</p>
          </div>
          {footer(pg_num)}
        </section>''')

    # PAGE 6: Payment Plan Architecture & AED Breakdown
    pg_num = len(pages) + 1
    bar_html = "".join(f'<div style="width:{m["pct"]}%;background:{bar_colors.get(m["phase"],"#1273C5")}"><span>{m["pct"]}%</span></div>' for m in milestones)
    pay_cols = priced_cats[:3]
    pay_head = "".join(f"<th>{e(c[0])}</th>" for c in pay_cols)
    pay_rows = []
    for m in milestones:
        vals = "".join(f'<td class="mono">{fmt_aed(c[3] * m["pct"] / 100)}</td>' for c in pay_cols)
        pay_rows.append(f'<tr><td class="mono accent">{m["pct"]}%</td><td><b>{e(m["label"])}</b><br/><span class="muted">{e(m.get("timing",""))}</span></td>{vals}</tr>')
    dld_vals = "".join(f'<td class="mono">{fmt_aed(c[3] * 0.04)}</td>' for c in pay_cols)
    tot_vals = "".join(f'<td class="mono"><b>{fmt_aed(c[3] * 1.04)}</b></td>' for c in pay_cols)
    pay_rows.append(f'<tr><td class="mono">4%</td><td><b>Dubai Land Department (DLD)</b><br/><span class="muted">Registration fee (extra)</span></td>{dld_vals}</tr>')
    pay_rows.append(f'<tr class="tot-row"><td></td><td><b>Total Price + 4% DLD</b></td>{tot_vals}</tr>')

    pages.append(f'''
    <section class="pg dark">
      <div class="pad-wrap">
        <div class="head-bar"><span class="eyebrow" style="color:#60C6F4">04 · PAYMENT ARCHITECTURE</span><img src="{logo_gold}" style="height:9mm;width:auto" /></div>
        <div style="display:flex;justify-content:space-between;align-items:flex-end;margin-bottom:5mm">
          <div><h2 style="color:#fff">{e(spec["paymentPlanLabel"])} Flexible Payment Plan</h2><p class="body-p" style="color:rgba(255,255,255,.72);margin:0">{e(spec.get("paymentHeadline",""))}</p></div>
          <div class="mono" style="color:#B5A180;font-size:11pt">HANDOVER {e(spec["handover"].upper())}</div>
        </div>
        <div class="pay-bar">{bar_html}</div>
        <table class="dark-tbl">
          <thead><tr><th style="width:18mm">Split</th><th>Milestone &amp; Timing</th>{pay_head}</tr></thead>
          <tbody>{''.join(pay_rows)}</tbody>
        </table>
        <p class="fine-note" style="color:rgba(255,255,255,.6);margin-top:4mm">{e(spec.get("adminFeeNote",""))} All off-plan payments are remitted directly to the DLD-regulated project escrow account.</p>
      </div>
      {footer(pg_num, dark=True)}
    </section>''')

    # PAGE 7: Curated Architectural & Interior Gallery Spread
    pg_num = len(pages) + 1
    pages.append(f'''
    <section class="pg white">
      <div class="gallery-grid">
        <div class="g-main"><img src="{r_uri(9)}" /></div>
        <div class="g-sub"><img src="{r_uri(10)}" /></div>
        <div class="g-sub"><img src="{r_uri(11)}" /></div>
        <div class="g-sub"><img src="{r_uri(6)}" /></div>
      </div>
      <div class="gallery-badge">
        <div class="eyebrow" style="color:#B5A180">05 · CRAFTED INTERIORS</div>
        <h2 style="color:#fff;font-size:24pt;margin:1mm 0">Warm Materiality &amp; Natural Light</h2>
      </div>
      {footer(pg_num)}
    </section>''')

    # PAGE 8: Curated Resort Amenities
    pg_num = len(pages) + 1
    amen_cards = []
    for g in spec.get("amenityGroups", [])[:4]:
        amen_cards.append(
            f'<div class="amen-box"><div class="eyebrow" style="color:#1273C5">{e(g["label"].upper())}</div>'
            f'<ul>{"".join(f"<li>{e(it)}</li>" for it in g["items"][:6])}</ul></div>'
        )
    pages.append(f'''
    <section class="pg stone">
      <div class="split-55">
        <div class="content-col">
          <div class="head-bar"><span class="eyebrow">06 · LIFESTYLE &amp; AMENITIES</span><img src="{logo_light}" style="height:8.5mm;width:auto" /></div>
          <h2>Curated Everyday Resort Living</h2>
          <div class="amen-grid">{''.join(amen_cards)}</div>
        </div>
        <div class="media-stack">
          <img src="{r_uri(3)}" />
          <img src="{r_uri(4)}" />
        </div>
      </div>
      {footer(pg_num)}
    </section>''')

    # PAGE 9: Strategic Connectivity & Verified Drive Times
    pg_num = len(pages) + 1
    dests = spec.get("destinations", [])[:12]
    max_m = max((d["mins"] for d in dests), default=45)
    dest_html = "".join(
        f'<div class="dest-row"><div class="dest-top"><span>{e(d["name"])}</span><b class="mono">{d["mins"]} min</b></div>'
        f'<div class="dest-track"><div class="dest-fill" style="width:{min(100, round(d["mins"]/max_m*100))}%"></div></div></div>'
        for d in dests
    )
    pages.append(f'''
    <section class="pg white">
      <div class="split-45">
        <div class="content-col" style="background:#0E1925;color:#fff;padding:14mm 12mm">
          <div class="eyebrow" style="color:#60C6F4">07 · CONNECTIVITY</div>
          <h2 style="color:#fff;margin-top:2mm">{e(spec["community"])}, {e(spec["emirate"])}</h2>
          <p class="body-p" style="color:rgba(255,255,255,.78)">{e(spec.get("locationSummary",""))}</p>
          <div class="loc-pills">{''.join(f'<span>{e(h)}</span>' for h in spec.get("locationHighlights", []))}</div>
          <div style="margin-top:auto"><img src="{r_uri(5)}" style="width:100%;height:54mm;object-fit:cover;border-radius:3mm;border:1px solid rgba(181,161,128,.35)" /></div>
        </div>
        <div class="content-col" style="padding:14mm 14mm 16mm">
          <div class="head-bar"><span class="eyebrow">CITYWIDE DRIVE TIMES</span><img src="{logo_light}" style="height:8mm;width:auto" /></div>
          <div class="dest-grid">{dest_html}</div>
        </div>
      </div>
      {footer(pg_num)}
    </section>''')

    # PAGE 10: SWK Properties Back Cover + QR Advisory
    pg_num = len(pages) + 1
    pages.append(f'''
    <section class="pg dark">
      <div class="split-45">
        <div class="media-col"><img src="{r_uri(2)}" /></div>
        <div class="back-col">
          {f'<img class="wm-emblem" src="{emblem_white}" />' if emblem_white else ''}
          <img src="{logo_gold}" style="height:16mm;width:auto;position:relative" />
          <div class="eyebrow" style="color:#B5A180;margin-top:12mm;position:relative">EXCLUSIVE ADVISORY &amp; PRIORITY ALLOCATION</div>
          <h2 style="color:#fff;font-size:32pt;margin:2mm 0 4mm;position:relative">Reserve with SWK Properties</h2>
          <div class="mono" style="font-size:26pt;color:#60C6F4;letter-spacing:.02em;position:relative">+971 55 155 4680</div>
          <p class="body-p" style="color:rgba(255,255,255,.8);margin-top:4mm;position:relative">
            info@swkpropertiesuae.com · www.swkpropertiesuae.com<br/>
            25th Floor, Al Saqr Building, Sheikh Zayed Road, Dubai, UAE
          </p>
          <div class="qr-card">
            <div class="qr-box">{qr_svg}</div>
            <div>
              <div style="font-weight:700;font-size:10.5pt;color:#fff">Scan for Live Interactive Deal Room</div>
              <div style="font-size:9pt;color:rgba(255,255,255,.72);margin-top:1.5mm">Watch the narrated cinema film, filter floor plans, calculate payment milestones &amp; submit your EOI instantly.</div>
              <div class="mono" style="font-size:8.5pt;color:#60C6F4;margin-top:2mm">{e(share_url)}</div>
            </div>
          </div>
          <div class="legal-foot">SWK Properties LLC · إس دبليو كي العقارية · RERA ORN 51517 · DET License 1511391. All prices, floor areas, payment schedules, and handover dates are indicative guides subject to live developer confirmation and SPA terms.</div>
        </div>
      </div>
    </section>''')

    return f'''<!doctype html><html lang="en"><head><meta charset="utf-8"><title>{e(spec["title"])} — SWK Properties Executive Brochure</title>
<style>
{font_face_css()}
@page {{ size: 297mm 210mm; margin: 0; }}
* {{ box-sizing: border-box; margin: 0; padding: 0; }}
html {{ -webkit-print-color-adjust: exact; print-color-adjust: exact; }}
body {{ font-family: 'SWKSans', 'Inter', system-ui, sans-serif; color: #0C2645; background: #0E1925; }}
.mono {{ font-family: 'SWKMono', ui-monospace, monospace; font-variant-numeric: tabular-nums; }}
.pg {{ position: relative; width: 297mm; height: 210mm; overflow: hidden; break-after: page; page-break-after: always; }}
.pg:last-child {{ break-after: auto; page-break-after: auto; }}
.pg.dark {{ background: #0E1925; color: #fff; }}
.pg.stone {{ background: #F6F4EF; }}
.pg.white {{ background: #FFFFFF; }}
.bg-img {{ position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; }}
.cover-scrim {{ position: absolute; inset: 0; background: linear-gradient(180deg, rgba(14,25,37,.72) 0%, rgba(14,25,37,.18) 38%, rgba(14,25,37,.92) 100%); }}
.cover-top {{ position: absolute; top: 12mm; left: 16mm; right: 16mm; display: flex; justify-content: space-between; align-items: center; padding-bottom: 5mm; border-bottom: 1px solid rgba(181,161,128,.45); }}
.mono-pill {{ font-family: 'SWKMono', monospace; font-size: 8.5pt; letter-spacing: .12em; color: #F6F4EF; border: 1px solid rgba(181,161,128,.6); padding: 2mm 4.5mm; border-radius: 999px; background: rgba(14,25,37,.55); }}
.cover-bottom {{ position: absolute; left: 16mm; right: 16mm; bottom: 14mm; }}
.eyebrow {{ font-family: 'SWKSans', sans-serif; font-size: 8.5pt; font-weight: 600; letter-spacing: .2em; color: #1273C5; text-transform: uppercase; }}
h1 {{ font-family: 'SWKSerif', Georgia, serif; font-size: 48pt; font-weight: 600; line-height: 1.02; color: #fff; margin: 3mm 0 3mm; }}
h2 {{ font-family: 'SWKSerif', Georgia, serif; font-size: 26pt; font-weight: 600; line-height: 1.1; color: #0C2645; margin: 2mm 0 4mm; }}
.cover-lead {{ font-size: 13pt; color: rgba(255,255,255,.88); max-width: 190mm; }}
.cover-stats {{ display: grid; grid-template-columns: repeat(4, 1fr); gap: 5mm; margin-top: 8mm; padding-top: 6mm; border-top: 1px solid rgba(181,161,128,.45); }}
.cover-stats span {{ display: block; font-size: 7.5pt; letter-spacing: .18em; color: #B5A180; margin-bottom: 1.5mm; }}
.cover-stats strong {{ font-family: 'SWKMono', monospace; font-size: 14pt; color: #fff; font-weight: 600; }}
.split-45 {{ display: grid; grid-template-columns: 128mm 1fr; height: 100%; }}
.split-55 {{ display: grid; grid-template-columns: 166mm 1fr; height: 100%; }}
.split-62 {{ display: grid; grid-template-columns: 184mm 1fr; height: 100%; }}
.media-col img {{ width: 100%; height: 100%; object-fit: cover; display: block; }}
.media-stack {{ display: grid; grid-template-rows: 1fr 1fr; gap: 2mm; height: 100%; }}
.media-stack img {{ width: 100%; height: 100%; object-fit: cover; display: block; }}
.content-col {{ padding: 13mm 14mm 18mm; display: flex; flex-direction: column; }}
.pad-wrap {{ padding: 12mm 15mm 18mm; height: 100%; display: flex; flex-direction: column; }}
.head-bar {{ display: flex; justify-content: space-between; align-items: center; margin-bottom: 3mm; padding-bottom: 2.5mm; border-bottom: 1px solid rgba(181,161,128,.4); }}
.body-p {{ font-size: 10pt; line-height: 1.55; color: #334155; margin-bottom: 5mm; }}
.spec-tbl {{ width: 100%; border-collapse: collapse; }}
.spec-tbl td {{ padding: 2.3mm 0; border-bottom: 1px solid rgba(14,25,37,.1); font-size: 9.5pt; }}
.spec-tbl .k {{ color: #64748B; }}
.spec-tbl .v {{ text-align: right; font-weight: 600; color: #0E1925; }}
.proof-strip {{ display: grid; grid-template-columns: repeat(4, 1fr); gap: 3mm; margin-top: auto; padding-top: 4mm; }}
.proof-box {{ background: #0E1925; color: #fff; padding: 3.5mm; border-radius: 2.5mm; border-top: 2px solid #B5A180; }}
.proof-box .big {{ font-size: 12.5pt; color: #60C6F4; font-weight: 700; }}
.proof-box .lbl {{ font-size: 7.5pt; color: rgba(255,255,255,.78); margin-top: 1mm; }}
.data-tbl {{ width: 100%; border-collapse: collapse; margin-top: 2mm; }}
.data-tbl th {{ text-align: left; font-size: 8pt; text-transform: uppercase; letter-spacing: .14em; color: #64748B; padding: 2.5mm 2mm; border-bottom: 1.5px solid #0E1925; }}
.data-tbl th:last-child, .data-tbl td:last-child {{ text-align: right; }}
.data-tbl td {{ padding: 3.4mm 2mm; border-bottom: 1px solid rgba(14,25,37,.1); font-size: 10pt; }}
.serif-cell {{ font-family: 'SWKSerif', serif; font-size: 13pt; font-weight: 600; color: #0C2645; }}
.accent {{ color: #1273C5; font-weight: 700; }}
.highlights-box {{ margin-top: auto; background: #F6F4EF; border: 1px solid rgba(181,161,128,.45); border-radius: 3mm; padding: 5mm; }}
.chip-grid {{ display: grid; grid-template-columns: 1fr 1fr; gap: 2.2mm 5mm; }}
.chip {{ font-size: 9pt; color: #0E1925; font-weight: 500; }}
.fp-grid {{ display: grid; grid-template-columns: repeat(3, 1fr); gap: 6mm; flex: 1; margin-top: 3mm; }}
.fp-card {{ background: #fff; border: 1px solid rgba(14,25,37,.1); border-radius: 3mm; overflow: hidden; display: flex; flex-direction: column; }}
.fp-img {{ flex: 1; padding: 3mm; display: flex; align-items: center; justify-content: center; background: #fff; min-height: 0; }}
.fp-img img {{ max-width: 100%; max-height: 108mm; object-fit: contain; }}
.fp-meta {{ padding: 3.5mm 4.5mm; background: #0E1925; color: #fff; }}
.fp-title {{ font-family: 'SWKSerif', serif; font-size: 13pt; font-weight: 600; }}
.fp-sub {{ font-size: 7.5pt; color: rgba(255,255,255,.68); margin: .8mm 0 2mm; }}
.fp-row {{ display: flex; justify-content: space-between; font-size: 9pt; }}
.fp-row .accent {{ color: #60C6F4; }}
.fine-note {{ font-size: 8pt; color: #64748B; margin-top: 3mm; }}
.pay-bar {{ display: flex; height: 11mm; border-radius: 999px; overflow: hidden; margin-bottom: 6mm; border: 1px solid rgba(255,255,255,.15); }}
.pay-bar div {{ display: flex; align-items: center; justify-content: center; font-family: 'SWKMono', monospace; font-size: 9pt; font-weight: 700; color: #fff; }}
.dark-tbl {{ width: 100%; border-collapse: collapse; }}
.dark-tbl th {{ text-align: left; font-size: 8pt; letter-spacing: .14em; text-transform: uppercase; color: #B5A180; padding: 2.5mm 2mm; border-bottom: 1px solid rgba(181,161,128,.45); }}
.dark-tbl th:nth-child(n+3), .dark-tbl td:nth-child(n+3) {{ text-align: right; }}
.dark-tbl td {{ padding: 2.8mm 2mm; border-bottom: 1px solid rgba(255,255,255,.12); font-size: 9.5pt; color: #fff; }}
.dark-tbl .accent {{ color: #60C6F4; font-size: 12pt; }}
.dark-tbl .muted {{ font-size: 8pt; color: rgba(255,255,255,.62); }}
.dark-tbl .tot-row td {{ border-top: 1.5px solid #B5A180; border-bottom: none; padding-top: 3.5mm; color: #60C6F4; }}
.gallery-grid {{ position: absolute; inset: 0 0 12mm 0; display: grid; grid-template-columns: 1.65fr 1fr; grid-template-rows: 1fr 1fr 1fr; gap: 2mm; background: #fff; }}
.g-main {{ grid-row: 1 / -1; min-height: 0; }}
.g-main img, .g-sub img {{ width: 100%; height: 100%; object-fit: cover; display: block; }}
.g-sub {{ min-height: 0; }}
.gallery-badge {{ position: absolute; left: 10mm; bottom: 18mm; background: rgba(14,25,37,.9); padding: 6mm 9mm; border-radius: 3mm; border-left: 3px solid #B5A180; }}
.amen-grid {{ display: grid; grid-template-columns: 1fr 1fr; gap: 5mm; margin-top: 3mm; flex: 1; }}
.amen-box {{ background: #fff; border: 1px solid rgba(14,25,37,.08); border-radius: 3mm; padding: 5mm; border-top: 2px solid #B5A180; }}
.amen-box ul {{ list-style: none; margin-top: 2.5mm; }}
.amen-box li {{ font-size: 9pt; color: #0E1925; padding: 1.2mm 0; border-bottom: 1px dashed rgba(14,25,37,.08); }}
.loc-pills {{ display: flex; flex-wrap: wrap; gap: 2mm; margin: 3mm 0 5mm; }}
.loc-pills span {{ font-size: 8pt; padding: 1.5mm 3.5mm; border-radius: 999px; background: rgba(96,198,244,.14); color: #60C6F4; border: 1px solid rgba(96,198,244,.32); }}
.dest-grid {{ display: grid; grid-template-columns: 1fr 1fr; gap: 3.2mm 7mm; margin-top: 2mm; }}
.dest-row {{ padding-top: 1.5mm; }}
.dest-top {{ display: flex; justify-content: space-between; font-size: 8.8pt; color: #0E1925; margin-bottom: 1.3mm; }}
.dest-track {{ height: 2mm; background: #E2E8F0; border-radius: 999px; overflow: hidden; }}
.dest-fill {{ height: 100%; background: linear-gradient(90deg, #0E1925, #1273C5); border-radius: 999px; }}
.back-col {{ position: relative; padding: 16mm 16mm 14mm; display: flex; flex-direction: column; overflow: hidden; }}
.wm-emblem {{ position: absolute; right: -18mm; bottom: -16mm; width: 105mm; opacity: .06; pointer-events: none; }}
.qr-card {{ display: flex; gap: 6mm; align-items: center; background: #162436; border: 1px solid rgba(181,161,128,.4); border-radius: 3.5mm; padding: 5mm; margin-top: 9mm; position: relative; }}
.qr-box {{ width: 28mm; height: 28mm; background: #fff; padding: 2mm; border-radius: 2mm; flex-shrink: 0; }}
.qr-box svg {{ width: 100%; height: 100%; display: block; }}
.legal-foot {{ margin-top: auto; font-size: 7.5pt; line-height: 1.45; color: rgba(255,255,255,.55); border-top: 1px solid rgba(181,161,128,.28); padding-top: 4mm; position: relative; }}
.pg-foot {{ position: absolute; left: 14mm; right: 14mm; bottom: 5mm; padding-top: 2mm; display: flex; justify-content: space-between; font-family: 'SWKMono', monospace; font-size: 7.2pt; letter-spacing: .08em; }}
</style></head><body>{''.join(pages)}</body></html>'''


def html_to_pdf(html_str: str, out_pdf: str, landscape: bool = True):
    with tempfile.NamedTemporaryFile("w", suffix=".html", delete=False, encoding="utf-8") as tf:
        tf.write(html_str)
        html_path = tf.name
    try:
        js = f"""
        const {{ chromium }} = require('playwright-core');
        (async () => {{
          const browser = await chromium.launch({{ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--disable-gpu'] }});
          const page = await browser.newPage();
          await page.goto('file://{html_path}', {{ waitUntil: 'networkidle' }});
          await page.evaluate(() => document.fonts.ready);
          await page.pdf({{ path: {json.dumps(out_pdf)}, format: 'A4', landscape: {str(landscape).lower()}, printBackground: true, preferCSSPageSize: true, margin: {{ top: 0, right: 0, bottom: 0, left: 0 }} }});
          await browser.close();
        }})().catch(e => {{ console.error(e); process.exit(1); }});
        """
        subprocess.run(["node", "-e", js], cwd=REPO_ROOT, check=True)
    finally:
        if os.path.exists(html_path):
            os.remove(html_path)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--spec", required=True)
    ap.add_argument("--media", required=True)
    ap.add_argument("--out", required=True)
    ap.add_argument("--url", default="")
    args = ap.parse_args()

    spec = json.load(open(args.spec))
    share_url = args.url or f"https://os.swk.properties/p/{spec['slug']}"
    out_pdf = args.out if args.out.endswith(".pdf") else os.path.join(args.out, "brochure.pdf")
    os.makedirs(os.path.dirname(os.path.abspath(out_pdf)), exist_ok=True)
    html_str = build_html(spec, args.media, share_url)
    html_to_pdf(html_str, out_pdf, landscape=True)
    print(f"brochure -> {out_pdf} ({os.path.getsize(out_pdf)//1024} KB)")


if __name__ == "__main__":
    main()
