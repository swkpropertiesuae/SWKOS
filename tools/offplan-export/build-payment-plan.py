#!/usr/bin/env python3
"""Builds a 2-page A4 Portrait SWK Properties Executive Payment Plan Schedule PDF."""
import argparse, html, json, os
import segno
from build_brochure_helpers import data_uri, font_face_css, fmt_aed, html_to_pdf, img_uri, REPO_ROOT

e = html.escape


def build_payment_html(spec: dict, media_dir: str, share_url: str) -> str:
    logo_gold = data_uri(os.path.join(REPO_ROOT, "public/brand/swk-logo-gold.png"), "image/png")
    qr_svg = segno.make(share_url, error="m").svg_inline(scale=1, border=1, dark="#0E1925", omitsize=True)
    renders = [r["file"] for r in spec.get("brochureRenders", []) if os.path.exists(os.path.join(media_dir, r["file"]))]
    hero = img_uri(media_dir, renders[0]) if renders else ""

    cat_order = [("studio", "Studio"), ("1", "1-Bedroom"), ("2", "2-Bedroom"), ("3+", "3+ Bedroom"), ("villa", "Villa")]
    cols = []
    for ck, lbl in cat_order:
        items = [u for u in spec.get("floorplanPages", []) if u.get("category") == ck and u.get("priceAed")]
        if items:
            cols.append((lbl, min(u["priceAed"] for u in items)))
    if not cols and spec.get("fromPriceAed"):
        cols.append(("Starting Unit", spec["fromPriceAed"]))
    cols = cols[:3]

    milestones = spec.get("milestones", [])
    bar_colors = {"book": "#0E1925", "mid": "#1273C5", "hand": "#B5A180", "after": "#60C6F4"}
    bar_html = "".join(f'<div style="width:{m["pct"]}%;background:{bar_colors.get(m["phase"],"#1273C5")}">{m["pct"]}%</div>' for m in milestones)

    rows_html = []
    for m in milestones:
        vals = "".join(f'<td class="mono">{fmt_aed(c[1] * m["pct"] / 100)}</td>' for c in cols)
        rows_html.append(f'<tr><td class="mono pct">{m["pct"]}%</td><td><b>{e(m["label"])}</b><br/><span class="muted">{e(m.get("timing",""))}</span></td>{vals}</tr>')
    dld_vals = "".join(f'<td class="mono">{fmt_aed(c[1] * 0.04)}</td>' for c in cols)
    tot_vals = "".join(f'<td class="mono"><b>{fmt_aed(c[1] * 1.04)}</b></td>' for c in cols)
    rows_html.append(f'<tr><td class="mono pct">4%</td><td><b>Dubai Land Department (DLD)</b><br/><span class="muted">Registration fee (payable on booking)</span></td>{dld_vals}</tr>')
    rows_html.append(f'<tr class="tot"><td></td><td><b>Total Price + 4% DLD</b></td>{tot_vals}</tr>')

    eoi_tiers = spec.get("eoi", {}).get("tiers", [])
    notes = [
        ("Payment Structure", f"{spec['paymentPlanLabel']} — {spec.get('paymentHeadline','')}"),
        ("Estimated Handover", f"{spec['handover']} (subject to DLD construction milestones)"),
        ("DLD & Admin Charges", spec.get("adminFeeNote") or "4% Dubai Land Department registration fee payable on booking."),
        ("Escrow Protection", f"All off-plan instalments are deposited strictly into the DLD-regulated escrow account{' (Project #' + str(spec['dldProjectNo']) + ')' if spec.get('dldProjectNo') else ''}."),
        ("UAE Mortgage Advisory", "Non-resident & UAE resident mortgage pre-approval available via SWK Advisory prior to handover."),
        ("Buyer Commission", "0% primary buyer commission on direct developer off-plan allocations through SWK Properties LLC."),
    ]

    return f'''<!doctype html><html lang="en"><head><meta charset="utf-8"><title>{e(spec["title"])} — Payment Plan Schedule</title>
<style>
{font_face_css()}
@page {{ size: 210mm 297mm; margin: 0; }}
* {{ box-sizing: border-box; margin: 0; padding: 0; }}
html {{ -webkit-print-color-adjust: exact; print-color-adjust: exact; }}
body {{ font-family: 'SWKSans', 'Inter', system-ui, sans-serif; color: #0C2645; }}
.mono {{ font-family: 'SWKMono', monospace; font-variant-numeric: tabular-nums; }}
.pg {{ position: relative; width: 210mm; height: 297mm; overflow: hidden; break-after: page; background: #F6F4EF; }}
.pg:last-child {{ break-after: auto; }}
.hero-band {{ position: relative; height: 76mm; background: #0E1925; overflow: hidden; }}
.hero-band img.bg {{ position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; opacity: .45; }}
.hero-in {{ position: relative; padding: 10mm 14mm; height: 100%; display: flex; flex-direction: column; justify-content: space-between; }}
.top-row {{ display: flex; justify-content: space-between; align-items: center; border-bottom: 1px solid rgba(181,161,128,.45); padding-bottom: 4mm; }}
.tag {{ font-family: 'SWKMono', monospace; font-size: 8pt; letter-spacing: .12em; color: #B5A180; }}
h1 {{ font-family: 'SWKSerif', Georgia, serif; font-size: 30pt; color: #fff; font-weight: 600; line-height: 1.05; }}
.sub {{ color: rgba(255,255,255,.85); font-size: 10pt; margin-top: 1.5mm; }}
.pad {{ padding: 10mm 14mm; }}
.eyebrow {{ font-size: 8pt; font-weight: 700; letter-spacing: .18em; color: #1273C5; text-transform: uppercase; margin-bottom: 2.5mm; }}
.pay-bar {{ display: flex; height: 10mm; border-radius: 999px; overflow: hidden; margin: 3mm 0 6mm; }}
.pay-bar div {{ display: flex; align-items: center; justify-content: center; font-family: 'SWKMono', monospace; font-size: 8.5pt; font-weight: 700; color: #fff; }}
.card {{ background: #fff; border: 1px solid rgba(14,25,37,.1); border-radius: 3.5mm; padding: 6mm; margin-bottom: 6mm; }}
table {{ width: 100%; border-collapse: collapse; }}
th {{ text-align: left; font-size: 7.8pt; letter-spacing: .12em; text-transform: uppercase; color: #64748B; padding: 2mm 1.5mm; border-bottom: 1.5px solid #0E1925; }}
th:nth-child(n+3), td:nth-child(n+3) {{ text-align: right; }}
td {{ padding: 3mm 1.5mm; border-bottom: 1px solid rgba(14,25,37,.08); font-size: 9.2pt; vertical-align: middle; }}
.pct {{ color: #1273C5; font-size: 12pt; font-weight: 700; width: 17mm; }}
.muted {{ font-size: 7.8pt; color: #64748B; }}
tr.tot td {{ border-top: 1.5px solid #0E1925; border-bottom: none; padding-top: 3.5mm; color: #0E1925; font-size: 9.8pt; }}
.eoi-grid {{ display: grid; grid-template-columns: repeat(2, 1fr); gap: 4mm; margin-top: 3mm; }}
.eoi-pill {{ background: #0E1925; color: #fff; padding: 4mm 5mm; border-radius: 2.5mm; border-left: 3px solid #B5A180; }}
.eoi-pill span {{ display: block; font-size: 8pt; color: rgba(255,255,255,.72); }}
.eoi-pill strong {{ font-family: 'SWKMono', monospace; font-size: 13pt; color: #60C6F4; }}
.info-tbl td:first-child {{ width: 45mm; font-weight: 700; color: #0E1925; }}
.info-tbl td {{ text-align: left !important; padding: 3.4mm 1mm; line-height: 1.45; }}
.foot-dark {{ position: absolute; left: 0; right: 0; bottom: 0; background: #0E1925; color: #fff; padding: 10mm 14mm; display: flex; justify-content: space-between; align-items: center; border-top: 2px solid #B5A180; }}
.qr-box {{ width: 26mm; height: 26mm; background: #fff; padding: 2mm; border-radius: 2mm; flex-shrink: 0; }}
.qr-box svg {{ width: 100%; height: 100%; display: block; }}
</style></head><body>
<section class="pg">
  <div class="hero-band">
    {f'<img class="bg" src="{hero}" />' if hero else ''}
    <div class="hero-in">
      <div class="top-row"><img src="{logo_gold}" style="height:11mm;width:auto" /><span class="tag">OFFICIAL PAYMENT PLAN SCHEDULE · RERA ORN 51517</span></div>
      <div>
        <h1>{e(spec["title"])}</h1>
        <div class="sub">{e(spec["community"])}, {e(spec["emirate"])} · {e(spec["paymentPlanLabel"])} Payment Plan · Handover {e(spec["handover"])}</div>
      </div>
    </div>
  </div>
  <div class="pad">
    <div class="card">
      <div class="eyebrow">MILESTONE SPLIT VISUALIZATION</div>
      <div class="pay-bar">{bar_html}</div>
      <table>
        <thead><tr><th>Split</th><th>Milestone &amp; Timing</th>{''.join(f'<th>{e(c[0])}</th>' for c in cols)}</tr></thead>
        <tbody>{''.join(rows_html)}</tbody>
      </table>
    </div>
    <div class="card">
      <div class="eyebrow">EXPRESSION OF INTEREST (EOI) · PRIORITY ALLOCATION</div>
      <p style="font-size:9.2pt;color:#334155">{e(spec.get("eoi",{}).get("priorityNote","Submit your EOI via SWK Properties for priority floor & view selection."))}</p>
      {('<div class="eoi-grid">' + ''.join(f'<div class="eoi-pill"><span>{e(t.get("label",""))}</span><strong>{e(t.get("amount",""))}</strong></div>' for t in eoi_tiers) + '</div>') if eoi_tiers else ''}
    </div>
  </div>
</section>
<section class="pg">
  <div class="pad" style="padding-top:14mm">
    <div class="eyebrow">BUYER ADVISORY &amp; TRANSACTION SUMMARY</div>
    <h1 style="color:#0C2645;font-size:24pt;margin-bottom:5mm">{e(spec["shortName"])} — Before You Reserve</h1>
    <div class="card">
      <table class="info-tbl">
        {''.join(f'<tr><td>{e(k)}</td><td>{e(v)}</td></tr>' for k,v in notes)}
      </table>
    </div>
    <p style="font-size:8.2pt;color:#64748B;line-height:1.5">
      Disclaimer: Figures reflect launch guide pricing verified by SWK Properties LLC and are provided for informational planning only. Exact instalment dates, unit prices, DLD Oqood registration charges, and availability are governed solely by the developer&rsquo;s Booking Form and Sale &amp; Purchase Agreement (SPA).
    </p>
  </div>
  <div class="foot-dark">
    <div>
      <img src="{logo_gold}" style="height:10mm;width:auto;margin-bottom:3mm" />
      <div class="mono" style="font-size:18pt;color:#60C6F4;font-weight:700">+971 55 155 4680</div>
      <div style="font-size:8.8pt;color:rgba(255,255,255,.8);margin-top:1.5mm">info@swkpropertiesuae.com · www.swkpropertiesuae.com</div>
      <div style="font-size:7.8pt;color:#B5A180;margin-top:1mm">SWK Properties LLC · RERA ORN 51517 · DET LIC 1511391 · Al Saqr Building, SZR, Dubai</div>
    </div>
    <div class="qr-box">{qr_svg}</div>
  </div>
</section></body></html>'''


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--spec", required=True)
    ap.add_argument("--media", required=True)
    ap.add_argument("--out", required=True)
    ap.add_argument("--url", default="")
    args = ap.parse_args()

    spec = json.load(open(args.spec))
    share_url = args.url or f"https://os.swk.properties/p/{spec['slug']}"
    out_pdf = args.out if args.out.endswith(".pdf") else os.path.join(args.out, "payment-plan.pdf")
    os.makedirs(os.path.dirname(os.path.abspath(out_pdf)), exist_ok=True)
    html_to_pdf(build_payment_html(spec, args.media, share_url), out_pdf, landscape=False)
    print(f"payment-plan -> {out_pdf} ({os.path.getsize(out_pdf)//1024} KB)")


if __name__ == "__main__":
    main()
