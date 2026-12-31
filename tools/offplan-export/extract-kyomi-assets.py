#!/usr/bin/env python3
"""Extract clean architectural renders and floor plan sheets from developer PDFs into WebP + SWK OG card."""
import argparse, json, os
import pymupdf
from PIL import Image, ImageDraw, ImageFont

REPO_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))


def render_page(doc, page_1based: int, max_width: int, crop_bottom_ratio: float = 0.0) -> Image.Image:
    page = doc[page_1based - 1]
    scale = max(1.5, min(2.6, max_width / max(page.rect.width, 1)))
    pix = page.get_pixmap(matrix=pymupdf.Matrix(scale, scale), alpha=False)
    im = Image.frombytes("RGB", [pix.width, pix.height], pix.samples)
    if crop_bottom_ratio > 0:
        im = im.crop((0, 0, im.width, int(im.height * (1.0 - crop_bottom_ratio))))
    if im.width > max_width:
        im = im.resize((max_width, int(im.height * max_width / im.width)), Image.LANCZOS)
    return im


def build_og_card(hero_path: str, spec: dict, out_path: str):
    W, H = 1200, 630
    im = Image.open(hero_path).convert("RGB")
    k = max(W / im.width, H / im.height)
    im = im.resize((round(im.width * k), round(im.height * k)), Image.LANCZOS)
    x, y = (im.width - W) // 2, (im.height - H) // 2
    im = im.crop((x, y, x + W, y + H)).convert("RGBA")

    # Dark architectural navy bottom scrim + top-left logo bar
    overlay = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    od = ImageDraw.Draw(overlay)
    for row in range(H // 2, H):
        a = int(225 * ((row - H // 2) / (H / 2)) ** 1.35)
        od.line([(0, row), (W, row)], fill=(14, 25, 37, a))
    od.rectangle([(0, 0), (W, 96)], fill=(14, 25, 37, 210))
    od.rectangle([(0, 96), (W, 99)], fill=(181, 161, 128, 230))
    im = Image.alpha_composite(im, overlay)

    # Paste SWK Gold logo
    logo_path = os.path.join(REPO_ROOT, "public", "brand", "swk-logo-gold.png")
    if not os.path.exists(logo_path):
        logo_path = os.path.join(REPO_ROOT, "public", "brand", "swk-logo-white.png")
    if os.path.exists(logo_path):
        lg = Image.open(logo_path).convert("RGBA")
        bbox = lg.getbbox()
        if bbox:
            lg = lg.crop(bbox)
        lh = 56
        lw = round(lg.width * lh / lg.height)
        lg = lg.resize((lw, lh), Image.LANCZOS)
        im.alpha_composite(lg, (44, 20))

    draw = ImageDraw.Draw(im)
    font_serif = None
    font_sans = None
    for cand in [
        os.path.join(REPO_ROOT, "node_modules/@fontsource/cormorant-garamond/files/cormorant-garamond-latin-600-normal.woff"),
        "/usr/share/fonts/truetype/dejavu/DejaVuSerif-Bold.ttf",
    ]:
        if os.path.exists(cand) and cand.endswith(".ttf"):
            font_serif = cand
            break
    for cand in [
        "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
        "/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf",
    ]:
        if os.path.exists(cand):
            font_sans = cand
            break

    f_tag = ImageFont.truetype(font_sans, 20) if font_sans else ImageFont.load_default()
    f_title = ImageFont.truetype(font_serif or font_sans, 54) if (font_serif or font_sans) else ImageFont.load_default()
    f_sub = ImageFont.truetype(font_sans, 24) if font_sans else ImageFont.load_default()

    draw.text((W - 44, 36), "RERA ORN 51517  ·  0% BUYER FEE", font=f_tag, fill=(181, 161, 128, 255), anchor="ra")
    draw.text((48, H - 155), spec["title"], font=f_title, fill=(255, 255, 255, 255))
    price_str = f"From AED {spec['fromPriceAed']:,}" if spec.get("fromPriceAed") else "Direct Developer Allocation"
    sub = f"{spec['community']}, {spec['emirate']}  ·  {price_str}  ·  {spec['paymentPlanLabel']} Plan  ·  Handover {spec['handover']}"
    draw.text((48, H - 84), sub, font=f_sub, fill=(96, 198, 244, 255))

    im.convert("RGB").save(out_path, "JPEG", quality=86, optimize=True)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--brochure", required=True)
    ap.add_argument("--floorplans", required=True)
    ap.add_argument("--spec", required=True)
    ap.add_argument("--out", required=True)
    args = ap.parse_args()

    spec = json.load(open(args.spec))
    os.makedirs(args.out, exist_ok=True)

    bdoc = pymupdf.open(args.brochure)
    for item in spec["brochureRenders"]:
        im = render_page(bdoc, item["page"], max_width=1440, crop_bottom_ratio=0.045)
        out_f = os.path.join(args.out, item["file"])
        im.save(out_f, "WEBP", quality=82, method=4)
        print(f"render {item['file']} ({im.width}x{im.height}, {os.path.getsize(out_f)//1024}KB)")

    fdoc = pymupdf.open(args.floorplans)
    for item in spec["floorplanPages"]:
        im = render_page(fdoc, item["page"], max_width=1200, crop_bottom_ratio=0.0)
        out_f = os.path.join(args.out, item["file"])
        im.save(out_f, "WEBP", quality=84, method=4)
        print(f"plan   {item['file']} ({im.width}x{im.height}, {os.path.getsize(out_f)//1024}KB)")

    hero_path = os.path.join(args.out, spec["brochureRenders"][0]["file"])
    og_path = os.path.join(args.out, "og.jpg")
    build_og_card(hero_path, spec, og_path)
    print(f"og     og.jpg ({os.path.getsize(og_path)//1024}KB)")


if __name__ == "__main__":
    main()
