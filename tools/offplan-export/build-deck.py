#!/usr/bin/env python3
"""Builds a 10-slide 16:9 editable SWK Properties 2026-2027 PowerPoint Deck (.pptx)."""
import argparse, io, json, os
from PIL import Image
import segno
from pptx import Presentation
from pptx.dml.color import RGBColor as C
from pptx.enum.shapes import MSO_SHAPE as S
from pptx.enum.text import PP_ALIGN as AL, MSO_ANCHOR as AN
from pptx.util import Inches as I, Pt

REPO_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))

NAVY = C(0x0E, 0x19, 0x25)
ROYAL = C(0x0C, 0x26, 0x45)
SLATE = C(0x16, 0x24, 0x36)
CERULEAN = C(0x12, 0x73, 0xC5)
SKY = C(0x60, 0xC6, 0xF4)
GOLD = C(0xB5, 0xA1, 0x80)
STONE = C(0xF6, 0xF4, 0xEF)
WHITE = C(0xFF, 0xFF, 0xFF)
MUTED = C(0x5A, 0x6B, 0x7C)
HD = "Georgia"
TX = "Calibri"


def fmt_aed(n):
    return f"AED {int(round(n)):,}" if n else "On Request"


def build_deck(spec: dict, media_dir: str, out_pptx: str, share_url: str):
    prs = Presentation()
    prs.slide_width, prs.slide_height = I(13.333), I(7.5)
    blank = prs.slide_layouts[6]

    renders = [os.path.join(media_dir, r["file"]) for r in spec.get("brochureRenders", []) if os.path.exists(os.path.join(media_dir, r["file"]))]
    plans = [u for u in spec.get("floorplanPages", []) if os.path.exists(os.path.join(media_dir, u["file"])) and u.get("category") != "retail"]
    logo_gold = os.path.join(REPO_ROOT, "public/brand/swk-logo-gold.png")
    logo_light = os.path.join(REPO_ROOT, "public/brand/swk-full-logo-light.png")

    def r_at(i):
        return renders[i % len(renders)] if renders else None

    def add_bg(slide, color):
        bg = slide.shapes.add_shape(S.RECTANGLE, 0, 0, I(13.333), I(7.5))
        bg.fill.solid()
        bg.fill.fore_color.rgb = color
        bg.line.fill.background()
        return bg

    def rect(slide, x, y, w, h, color, border=None):
        sh = slide.shapes.add_shape(S.RECTANGLE, I(x), I(y), I(w), I(h))
        sh.fill.solid()
        sh.fill.fore_color.rgb = color
        if border:
            sh.line.color.rgb = border
            sh.line.width = Pt(1)
        else:
            sh.line.fill.background()
        return sh

    def textbox(slide, x, y, w, h, text, size=15, font=TX, bold=False, color=ROYAL, align=AL.LEFT):
        tb = slide.shapes.add_textbox(I(x), I(y), I(w), I(h))
        tf = tb.text_frame
        tf.word_wrap = True
        tf.margin_left = tf.margin_right = tf.margin_top = tf.margin_bottom = 0
        p = tf.paragraphs[0]
        p.alignment = align
        p.text = str(text)
        for r in p.runs:
            r.font.size = Pt(size)
            r.font.name = font
            r.font.bold = bold
            r.font.color.rgb = color
        return tb

    def pic(slide, path, x, y, w, h, fit=False):
        if not path or not os.path.exists(path):
            return
        im = Image.open(path).convert("RGB")
        if fit:
            k = min(w / im.width, h / im.height)
            nw, nh = im.width * k, im.height * k
            x += (w - nw) / 2
            y += (h - nh) / 2
            w, h = nw, nh
        else:
            r = w / h
            iw, ih = im.size
            cw, ch = (ih * r, ih) if iw / ih > r else (iw, iw / r)
            im = im.crop((int((iw - cw) / 2), int((ih - ch) / 2), int((iw + cw) / 2), int((ih + ch) / 2)))
        px = int(w * 115)
        if im.width > px:
            im = im.resize((px, max(1, int(im.height * px / im.width))), Image.LANCZOS)
        buf = io.BytesIO()
        im.save(buf, "JPEG", quality=84, optimize=True)
        buf.seek(0)
        slide.shapes.add_picture(buf, I(x), I(y), I(w), I(h))

    def add_logo(slide, dark=True, x=0.6, y=0.35, h=0.6):
        lp = logo_gold if dark else logo_light
        if os.path.exists(lp):
            slide.shapes.add_picture(lp, I(x), I(y), height=I(h))

    def add_footer(slide, num, dark=False):
        c = GOLD if dark else MUTED
        textbox(slide, 0.6, 7.12, 9.0, 0.28, "SWK PROPERTIES LLC  ·  RERA ORN 51517  ·  DET LIC 1511391  ·  +971 55 155 4680", 9, color=c)
        textbox(slide, 10.6, 7.12, 2.1, 0.28, f"{spec['shortName'].upper()}  ·  {num:02d}", 9, color=c, align=AL.RIGHT)

    def add_table(slide, x, y, w, rows, col_ratios, dark=False, font_size=12):
        rh = min(0.5, 4.3 / max(len(rows), 1))
        shp = slide.shapes.add_table(len(rows), len(rows[0]), I(x), I(y), I(w), I(rh * len(rows)))
        tbl = shp.table
        tot = sum(col_ratios)
        for ci, cr in enumerate(col_ratios):
            tbl.columns[ci].width = I(w * cr / tot)
        for ri, rvals in enumerate(rows):
            tbl.rows[ri].height = I(rh)
            for ci, val in enumerate(rvals):
                cell = tbl.cell(ri, ci)
                cell.text = str(val)
                cell.vertical_anchor = AN.MIDDLE
                cell.fill.solid()
                if ri == 0:
                    cell.fill.fore_color.rgb = SLATE if dark else NAVY
                else:
                    cell.fill.fore_color.rgb = (NAVY if ri % 2 == 1 else SLATE) if dark else (WHITE if ri % 2 == 1 else STONE)
                for p in cell.text_frame.paragraphs:
                    p.alignment = AL.RIGHT if ci >= len(rvals) - 1 else AL.LEFT
                    for run in p.runs:
                        run.font.name = TX
                        run.font.size = Pt(font_size - 1 if ri == 0 else font_size)
                        run.font.bold = ri == 0 or ri == len(rows) - 1
                        run.font.color.rgb = (GOLD if ri == 0 else WHITE) if dark else (WHITE if ri == 0 else ROYAL)

    # SLIDE 1: Cover
    s1 = prs.slides.add_slide(blank)
    add_bg(s1, NAVY)
    pic(s1, r_at(0), 5.6, 0, 7.733, 7.5)
    rect(s1, 0, 0, 5.9, 7.5, NAVY)
    rect(s1, 5.88, 0, 0.04, 7.5, GOLD)
    add_logo(s1, dark=True, x=0.65, y=0.5, h=0.72)
    textbox(s1, 0.65, 1.55, 4.9, 0.35, f"{spec['developer'].upper()}  ·  {spec['community'].upper()}", 10, bold=True, color=GOLD)
    textbox(s1, 0.65, 1.95, 4.9, 1.7, spec["shortName"], 38, font=HD, bold=True, color=WHITE)
    textbox(s1, 0.65, 3.7, 4.9, 1.1, spec["tagline"], 14, color=STONE)
    rect(s1, 0.65, 5.05, 4.8, 1.45, SLATE, border=GOLD)
    textbox(s1, 0.85, 5.2, 4.4, 0.35, f"STARTING FROM   {fmt_aed(spec.get('fromPriceAed'))}", 13, bold=True, color=SKY)
    textbox(s1, 0.85, 5.62, 4.4, 0.35, f"PAYMENT PLAN    {spec['paymentPlanLabel']}  ·  HANDOVER {spec['handover']}", 11, color=WHITE)
    textbox(s1, 0.85, 6.02, 4.4, 0.35, "0% BUYER COMMISSION  ·  SWK PROPERTIES LLC", 10, color=GOLD)
    s1.notes_slide.notes_text_frame.text = f"SWK Properties executive pitch deck for {spec['title']}. Direct contact: +971 55 155 4680."

    # SLIDE 2: Architectural Overview & Key Specs
    s2 = prs.slides.add_slide(blank)
    add_bg(s2, STONE)
    pic(s2, r_at(1), 0, 0, 5.1, 7.5)
    add_logo(s2, dark=False, x=10.6, y=0.35, h=0.45)
    textbox(s2, 5.6, 0.5, 4.8, 0.3, "01  ·  THE RESIDENCES", 10, bold=True, color=CERULEAN)
    textbox(s2, 5.6, 0.85, 7.1, 0.7, "Project Vision & Particulars", 28, font=HD, bold=True, color=ROYAL)
    textbox(s2, 5.6, 1.6, 7.1, 1.15, spec["description"], 12.5, color=MUTED)
    spec_rows = [
        ["Particular", "Verified Detail"],
        ["Developer", spec["developer"]],
        ["Community", f"{spec['community']}, {spec['emirate']}"],
        ["Configuration", spec.get("configuration") or "Residential Tower"],
        ["Total Units", spec.get("totalUnitsLabel") or str(spec.get("totalUnits") or "Boutique")],
        ["Ownership", spec.get("tenure") or "Freehold"],
        ["Payment Plan", spec["paymentPlanLabel"]],
        ["Estimated Handover", spec["handover"]],
    ]
    add_table(s2, 5.6, 2.9, 7.1, spec_rows, [2.6, 4.5], dark=False, font_size=12)
    add_footer(s2, 2)

    # SLIDE 3: Unit Mix & Pricing Guide
    s3 = prs.slides.add_slide(blank)
    add_bg(s3, WHITE)
    pic(s3, r_at(8), 8.6, 0, 4.733, 7.5)
    textbox(s3, 0.65, 0.5, 6.0, 0.3, "02  ·  UNIT MIX & PRICING", 10, bold=True, color=CERULEAN)
    textbox(s3, 0.65, 0.85, 7.4, 0.7, "Residences & Starting Guide", 28, font=HD, bold=True, color=ROYAL)
    textbox(s3, 0.65, 1.55, 7.5, 0.65, spec.get("pricingDisclosure") or "Direct developer pricing with 0% commission.", 11, color=MUTED)
    cat_order = [("studio", "Studio"), ("1", "1-Bedroom"), ("2", "2-Bedroom"), ("3+", "3+ Bedroom"), ("villa", "Villa / Townhouse"), ("retail", "Retail")]
    u_rows = [["Residence Type", "Size Range", "Units", "Starting Guide"]]
    priced_cats = []
    for ck, cl in cat_order:
        items = [u for u in spec.get("floorplanPages", []) if u.get("category") == ck]
        if not items:
            continue
        mins = [u["areaMinSqft"] for u in items if u.get("areaMinSqft")]
        maxs = [u.get("areaMaxSqft") or u.get("areaMinSqft") for u in items if u.get("areaMinSqft")]
        ps = [u["priceAed"] for u in items if u.get("priceAed")]
        cnt = sum(u.get("unitsCount") or 1 for u in items)
        sz = f"{min(mins):,} – {max(maxs):,} sq.ft." if mins and min(mins) != max(maxs) else (f"{min(mins):,} sq.ft." if mins else "TBA")
        u_rows.append([cl, sz, str(cnt), fmt_aed(min(ps)) if ps else "On Request"])
        if ps:
            priced_cats.append((cl, min(ps)))
    add_table(s3, 0.65, 2.35, 7.5, u_rows, [2.2, 2.0, 1.0, 2.3], dark=False, font_size=12)
    add_footer(s3, 3)

    # SLIDES 4 & 5: Curated Floor Plans
    for idx_chunk, start in enumerate(range(0, max(1, min(6, len(plans))), 3)):
        chunk = plans[start:start + 3]
        if not chunk:
            break
        sf = prs.slides.add_slide(blank)
        add_bg(sf, STONE)
        textbox(sf, 0.65, 0.45, 7.0, 0.3, "03  ·  ARCHITECTURAL FLOOR PLANS", 10, bold=True, color=CERULEAN)
        textbox(sf, 0.65, 0.8, 10.0, 0.6, "Verified Layouts & Spatial Dimensions", 26, font=HD, bold=True, color=ROYAL)
        for ci, u in enumerate(chunk):
            cx = 0.65 + ci * 4.1
            rect(sf, cx, 1.6, 3.85, 5.15, WHITE, border=GOLD)
            pic(sf, os.path.join(media_dir, u["file"]), cx + 0.12, 1.72, 3.6, 3.85, fit=True)
            rect(sf, cx, 5.7, 3.85, 1.05, NAVY)
            textbox(sf, cx + 0.16, 5.8, 3.53, 0.32, u["title"], 12.5, font=HD, bold=True, color=WHITE)
            sz = f"{u.get('areaMinSqft', 0):,} sq.ft."
            textbox(sf, cx + 0.16, 6.18, 1.7, 0.3, sz, 10.5, color=GOLD)
            textbox(sf, cx + 1.85, 6.18, 1.84, 0.3, fmt_aed(u.get("priceAed")), 10.5, bold=True, color=SKY, align=AL.RIGHT)
        add_footer(sf, len(prs.slides))

    # SLIDE 6: Payment Plan Architecture
    sp = prs.slides.add_slide(blank)
    add_bg(sp, NAVY)
    add_logo(sp, dark=True, x=10.4, y=0.35, h=0.45)
    textbox(sp, 0.65, 0.48, 6.0, 0.3, "04  ·  PAYMENT PLAN", 10, bold=True, color=SKY)
    textbox(sp, 0.65, 0.82, 9.0, 0.65, f"{spec['paymentPlanLabel']} Investor Payment Schedule", 28, font=HD, bold=True, color=WHITE)
    # Visual bar
    bar_colors = {"book": SLATE, "mid": CERULEAN, "hand": GOLD, "after": SKY}
    bx = 0.65
    for m in spec.get("milestones", []):
        bw = 12.0 * (m["pct"] / 100.0)
        rect(sp, bx, 1.65, max(0.45, bw - 0.04), 0.48, bar_colors.get(m["phase"], CERULEAN))
        textbox(sp, bx, 1.74, max(0.45, bw - 0.04), 0.3, f"{m['pct']}%", 11, bold=True, color=WHITE, align=AL.CENTER)
        bx += bw
    pay_cols = priced_cats[:3]
    p_rows = [["Split", "Milestone & Timing"] + [c[0] for c in pay_cols]]
    for m in spec.get("milestones", []):
        p_rows.append([f"{m['pct']}%", f"{m['label']} — {m.get('timing','')}"] + [fmt_aed(c[1] * m["pct"] / 100) for c in pay_cols])
    p_rows.append(["4%", "Dubai Land Department (DLD) Fee"] + [fmt_aed(c[1] * 0.04) for c in pay_cols])
    p_rows.append(["TOTAL", "Price + 4% DLD Registration"] + [fmt_aed(c[1] * 1.04) for c in pay_cols])
    add_table(sp, 0.65, 2.35, 12.0, p_rows, [1.1, 4.3] + [2.2] * len(pay_cols), dark=True, font_size=11.5)
    add_footer(sp, len(prs.slides), dark=True)

    # SLIDE 7: Gallery Collage
    sg = prs.slides.add_slide(blank)
    add_bg(sg, WHITE)
    pic(sg, r_at(9), 0, 0, 8.2, 7.5)
    pic(sg, r_at(10), 8.28, 0, 5.053, 2.45)
    pic(sg, r_at(11), 8.28, 2.52, 5.053, 2.45)
    pic(sg, r_at(6), 8.28, 5.04, 5.053, 2.46)
    rect(sg, 0.4, 5.75, 5.1, 1.25, NAVY, border=GOLD)
    textbox(sg, 0.65, 5.9, 4.6, 0.3, "05  ·  CRAFTED INTERIORS", 9.5, bold=True, color=GOLD)
    textbox(sg, 0.65, 6.22, 4.6, 0.6, "Open Layouts & Natural Light", 21, font=HD, bold=True, color=WHITE)

    # SLIDE 8: Amenities & Resort Lifestyle
    sa = prs.slides.add_slide(blank)
    add_bg(sa, STONE)
    pic(sa, r_at(3), 8.4, 0, 4.933, 3.7)
    pic(sa, r_at(4), 8.4, 3.8, 4.933, 3.7)
    textbox(sa, 0.65, 0.5, 6.0, 0.3, "06  ·  CURATED AMENITIES", 10, bold=True, color=CERULEAN)
    textbox(sa, 0.65, 0.85, 7.3, 0.65, "Everyday Resort Living", 28, font=HD, bold=True, color=ROYAL)
    for gi, g in enumerate(spec.get("amenityGroups", [])[:4]):
        gx = 0.65 + (gi % 2) * 3.8
        gy = 1.75 + (gi // 2) * 2.55
        rect(sa, gx, gy, 3.6, 2.35, WHITE, border=GOLD)
        textbox(sa, gx + 0.2, gy + 0.16, 3.2, 0.3, g["label"].upper(), 9.5, bold=True, color=CERULEAN)
        textbox(sa, gx + 0.2, gy + 0.52, 3.2, 1.7, "\n".join(f"•  {it}" for it in g["items"][:5]), 10.5, color=ROYAL)
    add_footer(sa, len(prs.slides))

    # SLIDE 9: Connectivity & Drive Times
    sl = prs.slides.add_slide(blank)
    add_bg(sl, WHITE)
    rect(sl, 0, 0, 5.1, 7.5, NAVY)
    textbox(sl, 0.6, 0.6, 4.0, 0.3, "07  ·  STRATEGIC LOCATION", 10, bold=True, color=SKY)
    textbox(sl, 0.6, 0.98, 4.1, 0.85, f"{spec['community']}, {spec['emirate']}", 26, font=HD, bold=True, color=WHITE)
    textbox(sl, 0.6, 1.95, 4.1, 2.1, spec.get("locationSummary", ""), 11.5, color=STONE)
    pic(sl, r_at(5), 0.6, 4.35, 4.0, 2.55)
    dests = spec.get("destinations", [])[:10]
    d_rows = [["Key Dubai Destination", "Category", "Drive Time"]] + [[d["name"], d.get("category", "Access"), f"{d['mins']} min"] for d in dests]
    add_table(sl, 5.55, 0.8, 7.2, d_rows, [4.2, 1.6, 1.4], dark=False, font_size=11.5)
    add_footer(sl, len(prs.slides))

    # SLIDE 10: SWK Advisory & QR Closing
    sc = prs.slides.add_slide(blank)
    add_bg(sc, NAVY)
    pic(sc, r_at(2), 0, 0, 5.2, 7.5)
    add_logo(sc, dark=True, x=5.8, y=0.65, h=0.8)
    textbox(sc, 5.8, 1.75, 6.8, 0.35, "EXCLUSIVE PRIVATE CLIENT ADVISORY", 10, bold=True, color=GOLD)
    textbox(sc, 5.8, 2.15, 6.8, 0.8, "Reserve with SWK Properties", 34, font=HD, bold=True, color=WHITE)
    textbox(sc, 5.8, 3.05, 6.8, 0.7, "+971 55 155 4680", 34, bold=True, color=SKY)
    textbox(sc, 5.8, 3.85, 6.8, 0.9, "info@swkpropertiesuae.com  ·  www.swkpropertiesuae.com\n25th Floor, Al Saqr Building, Sheikh Zayed Road, Dubai, UAE", 13, color=STONE)
    qbuf = io.BytesIO()
    segno.make(share_url, error="m").save(qbuf, kind="png", scale=8, border=2, dark="#0E1925")
    qbuf.seek(0)
    rect(sc, 5.8, 4.95, 6.8, 1.55, SLATE, border=GOLD)
    sc.shapes.add_picture(qbuf, I(6.0), I(5.1), I(1.25), I(1.25))
    textbox(sc, 7.45, 5.18, 4.9, 0.4, "Scan for Live Interactive Deal Room", 13, bold=True, color=WHITE)
    textbox(sc, 7.45, 5.58, 4.9, 0.7, f"Film, floor plans, payment calculator & EOI:\n{share_url}", 10.5, color=SKY)
    textbox(sc, 5.8, 6.72, 6.9, 0.55, "SWK Properties LLC · RERA ORN 51517 · DET LIC 1511391. Prices, layouts & handover dates are indicative and subject to developer SPA.", 8.5, color=GOLD)

    prs.core_properties.title = f"{spec['title']} — SWK Properties Presentation"
    prs.core_properties.author = "SWK Properties LLC"
    prs.core_properties.subject = "Off-Plan Investment Presentation"
    os.makedirs(os.path.dirname(os.path.abspath(out_pptx)), exist_ok=True)
    prs.save(out_pptx)
    print(f"pptx -> {out_pptx} ({len(prs.slides)} slides, {os.path.getsize(out_pptx)//1024} KB)")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--spec", required=True)
    ap.add_argument("--media", required=True)
    ap.add_argument("--out", required=True)
    ap.add_argument("--url", default="")
    args = ap.parse_args()
    spec = json.load(open(args.spec))
    share_url = args.url or f"https://os.swk.properties/p/{spec['slug']}"
    out_pptx = args.out if args.out.endswith(".pptx") else os.path.join(args.out, "presentation.pptx")
    build_deck(spec, args.media, out_pptx, share_url)


if __name__ == "__main__":
    main()
