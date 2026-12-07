#!/usr/bin/env python3
"""
World-class corporate vectorization & 3D app-icon pipeline for SWK Properties.
Source master artwork: /home/antigravity/upload/Gemini_Generated_Image_ihyno2ihyno2ihyn.jpg
3D App Icon sources:   swk_3d_app_icon_navy_*.jpg & swk_3d_emblem_isolated_*.jpg

Algorithm for crisp, zero-halo, zero-speckle 4-color cubic Bezier SVG vectorization:
1. Upscale 4x via Lanczos to smooth sub-pixel edges cleanly.
2. Compute exact ink coverage (alpha) & assign every foreground pixel to its true flat
   brand color using line-projection onto the White -> Color segment in RGB space.
   (This prevents anti-aliased cobalt-on-white edges from being misclassified as sky-blue
   or anti-aliased navy-on-white edges from being misclassified as silver-grey!)
3. Separate the clean geometric vertical divider line and render it as a mathematically
   perfect SVG <rect> (zero trace waviness!).
4. Run Potrace with tight curve optimization (--opttolerance 0.15) on each flat color
   layer + slight 2px under-bleed dilation on stacked layers so touching colors never
   show microscopic anti-alias seam cracks.
5. Produce:
   - Master Light Vector SVG (exact uploaded colors on transparent background)
   - Master Dark Vector SVG (pure white wordmark/contour + luminous cobalt/sky + crisp silver)
   - Standalone Emblem Vector SVGs (Light, Dark, Monochrome Navy, Monochrome White)
   - Transparent Dark-and-Bold Favicon Vector SVG (darkened high-contrast silver & bold lines,
     zero background, automatic dark-tab @media (prefers-color-scheme: dark) adaptation!)
   - Clean transparent cutout of the 3D sculpted emblem for Android Adaptive & Splash icons.
"""
import math, os, re, subprocess, sys, tempfile
from PIL import Image, ImageFilter, ImageDraw

SRC_LOGO = "/home/antigravity/upload/Gemini_Generated_Image_ihyno2ihyno2ihyn.jpg"
ICON_3D_NAVY = "/home/antigravity/.gemini/jetski/brain/v1/default/jetski_remote_agents_3p_devbox/693370b9-0770-4a78-9a6e-dc29f9ae2ef3/swk_3d_app_icon_navy_1796679109753.jpg"
ICON_3D_ISO = "/home/antigravity/.gemini/jetski/brain/v1/default/jetski_remote_agents_3p_devbox/693370b9-0770-4a78-9a6e-dc29f9ae2ef3/swk_3d_emblem_isolated_1796679112649.jpg"
OUT_DIR = sys.argv[1] if len(sys.argv) > 1 else "/tmp/swk_master_out"
os.makedirs(OUT_DIR, exist_ok=True)

# Exact sampled flat colors from uploaded master logo:
COLORS = {
    "navy":   (11, 37, 69),     # #0B2545
    "cobalt": (16, 116, 202),   # #1074CA
    "sky":    (90, 195, 253),   # #5AC3FD
    "silver": (136, 150, 163),  # #8896A3
}

PALETTE_LIGHT = {
    "navy":   "#0B2545",
    "cobalt": "#1074CA",
    "sky":    "#5AC3FD",
    "silver": "#8896A3",
}

PALETTE_DARK = {
    "navy":   "#FFFFFF",
    "cobalt": "#2E96F2",
    "sky":    "#6CD0FF",
    "silver": "#C8D6E3",
}

# Bold high-contrast favicon palette (transparent background, clearly visible & dark/bold even at 16px!)
PALETTE_FAVICON_LIGHT = {
    "navy":   "#061830",
    "cobalt": "#0B5FB0",
    "sky":    "#1EA1F2",
    "silver": "#4B5D70",
}

PALETTE_FAVICON_DARK = {
    "navy":   "#FFFFFF",
    "cobalt": "#3DA3FF",
    "sky":    "#74D4FF",
    "silver": "#CBD8E6",
}


def dist_to_white_segment(r, g, b, cr, cg, cb):
    """Distance from RGB pixel (r,g,b) to the blending segment from White(255,255,255) to Color(cr,cg,cb).
    Returns (perp_dist, t) where t in [0, 1] is the ink opacity along the segment."""
    vr, vg, vb = cr - 255.0, cg - 255.0, cb - 255.0
    v2 = vr * vr + vg * vg + vb * vb
    pr, pg, pb = r - 255.0, g - 255.0, b - 255.0
    t = max(0.0, min(1.0, (pr * vr + pg * vg + pb * vb) / v2))
    qr, qg, qb = 255.0 + t * vr, 255.0 + t * vg, 255.0 + t * vb
    dr, dg, db = r - qr, g - qg, b - qb
    return math.sqrt(dr * dr + dg * dg + db * db), t


def classify_pixels(im_rgb, skip_divider_x=None):
    """Two-pass color classifier separating flat silver (#8896A3) from anti-aliased navy edges.
    Because 48% navy blended with white has nearly identical RGB to 100% silver, we first find
    the true solid-navy core (lum < 90) and only treat mid-grey pixels within 1.5 original px
    of that navy core as anti-aliased navy edges; all other neutral mid-grey pixels are solid silver."""
    W, H = im_rgb.size
    px = im_rgb.load()

    # Pass 1: mark solid navy core pixels (dark, low-to-moderate chroma)
    navy_core = Image.new("L", (W, H), 0)
    nc_px = navy_core.load()
    for y in range(H):
        for x in range(W):
            if skip_divider_x and skip_divider_x[0] <= x <= skip_divider_x[1]:
                continue
            r, g, b = px[x, y]
            lum = 0.299 * r + 0.587 * g + 0.114 * b
            if lum < 92 and (b - r) < 95:
                nc_px[x, y] = 255

    # Dilate navy core by 5px (at 4x upscale = 1.25 original px) to define navy anti-alias halo zone
    navy_halo = navy_core.filter(ImageFilter.MaxFilter(11))
    nh_px = navy_halo.load()

    # Precompute White -> Cobalt and White -> Sky segments for blue pixels
    def seg_dist_t(r, g, b, cr, cg, cb):
        vr, vg, vb = cr - 255.0, cg - 255.0, cb - 255.0
        v2 = vr * vr + vg * vg + vb * vb
        pr, pg, pb = r - 255.0, g - 255.0, b - 255.0
        t = max(0.0, min(1.0, (pr * vr + pg * vg + pb * vb) / v2))
        dr, dg, db = pr - t * vr, pg - t * vg, pb - t * vb
        return math.sqrt(dr * dr + dg * dg + db * db), t

    masks = {k: Image.new("L", (W, H), 0) for k in COLORS}
    m_px = {k: masks[k].load() for k in COLORS}

    for y in range(H):
        for x in range(W):
            if skip_divider_x and skip_divider_x[0] <= x <= skip_divider_x[1]:
                continue
            r, g, b = px[x, y]
            if r > 236 and g > 236 and b > 236:
                continue

            lum = 0.299 * r + 0.587 * g + 0.114 * b
            chroma = max(r, g, b) - min(r, g, b)

            # 1. Definite solid navy core
            if nc_px[x, y]:
                m_px["navy"][x, y] = 255
                continue

            # 2. Neutral / silver-grey pixels (low chroma)
            if (b - r) <= 44 and chroma <= 48:
                if nh_px[x, y]:
                    # Anti-aliased edge of a solid navy shape
                    _, t_nav = seg_dist_t(r, g, b, *COLORS["navy"])
                    if t_nav >= 0.46:
                        m_px["navy"][x, y] = 255
                else:
                    # Solid silver structure (right tower crown, double arch)
                    _, t_sil = seg_dist_t(r, g, b, *COLORS["silver"])
                    if t_sil >= 0.44:
                        m_px["silver"][x, y] = 255
                continue

            # 3. Saturated blue pixels -> separate Sky (#5AC3FD) vs Cobalt (#1074CA) vs dark Navy edge
            d_cob, t_cob = seg_dist_t(r, g, b, *COLORS["cobalt"])
            d_sky, t_sky = seg_dist_t(r, g, b, *COLORS["sky"])
            d_nav, t_nav = seg_dist_t(r, g, b, *COLORS["navy"])

            # Sky blue is bright cyan-blue (high G and very high B, low R relative to B)
            # Cobalt anti-aliased on white has proportionally higher R at the same B!
            if d_sky + 3.0 < d_cob and b >= 185 and g >= 140:
                if t_sky >= 0.45:
                    m_px["sky"][x, y] = 255
            elif nh_px[x, y] and lum < 120 and d_nav < d_cob:
                if t_nav >= 0.46:
                    m_px["navy"][x, y] = 255
            else:
                if t_cob >= 0.45:
                    m_px["cobalt"][x, y] = 255

    # Clean tiny single-pixel stray specs on silver/sky via gentle median-like pass
    masks["silver"] = masks["silver"].filter(ImageFilter.MinFilter(3)).filter(ImageFilter.MaxFilter(3))
    return masks


def potrace_mask(mask_img, turdsize=18, alphamax=0.95, opttolerance=0.18):
    """Run potrace on a binary L image (255 = foreground) and return the combined SVG path `d` strings
    plus potrace transform attributes."""
    with tempfile.TemporaryDirectory() as td:
        pbm = os.path.join(td, "in.pbm")
        svg = os.path.join(td, "out.svg")
        # Potrace traces BLACK pixels in PBM, so invert (foreground 255 -> 0 black)
        inv = mask_img.point(lambda v: 0 if v > 127 else 255).convert("1")
        inv.save(pbm)
        subprocess.run(
            [
                "potrace",
                "-s",
                "-t", str(turdsize),
                "-a", str(alphamax),
                "-O", str(opttolerance),
                "-o", svg,
                pbm,
            ],
            check=True,
        )
        raw = open(svg, "r", encoding="utf8").read()
        g_m = re.search(r'<g\s+transform="([^"]+)"', raw)
        transform = g_m.group(1) if g_m else ""
        paths = re.findall(r'<path\s+d="([^"]+)"', raw, re.S)
        paths = [re.sub(r"\s+", " ", p).strip() for p in paths]
        return transform, paths


def build_layered_svg(masks, W, H, palette, divider_rect=None, dilate_under=True,
                      css_dark_palette=None, pad_square=False, pad_frac=0.03):
    """Vectorize each layer with Potrace and assemble a single razor-sharp multi-layer SVG."""
    # Draw order: silver -> cobalt -> sky -> navy (navy outlines sit cleanly on top!)
    order = ["silver", "cobalt", "sky", "navy"]
    layer_data = {}
    for idx, k in enumerate(order):
        m = masks[k]
        if dilate_under and idx < len(order) - 1:
            # Tiny 1px dilation on lower layers prevents anti-aliasing seam gaps under upper outlines
            m = m.filter(ImageFilter.MaxFilter(3))
        transform, paths = potrace_mask(m, turdsize=16, alphamax=0.95, opttolerance=0.16)
        layer_data[k] = (transform, paths)

    if pad_square:
        side = max(W, H)
        pad = round(side * pad_frac)
        vb_w = side + pad * 2
        vb_h = side + pad * 2
        ox = round((vb_w - W) / 2)
        oy = round((vb_h - H) / 2)
    else:
        vb_w, vb_h = W, H
        ox, oy = 0, 0

    lines = [
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {vb_w} {vb_h}" width="{vb_w}" height="{vb_h}" shape-rendering="geometricPrecision">',
        "  <title>SWK Properties</title>",
    ]
    if css_dark_palette:
        lines.append("  <style>")
        for k in order:
            lines.append(f"    .swk-{k} {{ fill: {palette[k]}; }}")
        lines.append("    @media (prefers-color-scheme: dark) {")
        for k in order:
            lines.append(f"      .swk-{k} {{ fill: {css_dark_palette[k]}; }}")
        lines.append("    }")
        lines.append("  </style>")

    if ox or oy:
        lines.append(f'  <g transform="translate({ox},{oy})">')

    for k in order:
        transform, paths = layer_data[k]
        if not paths:
            continue
        d_all = " ".join(paths)
        attr = f'class="swk-{k}"' if css_dark_palette else f'fill="{palette[k]}"'
        lines.append(f'    <g transform="{transform}" {attr} stroke="none">')
        lines.append(f'      <path d="{d_all}"/>')
        lines.append("    </g>")

    if divider_rect:
        dx, dy, dw, dh = divider_rect
        attr = 'class="swk-silver"' if css_dark_palette else f'fill="{palette["silver"]}"'
        lines.append(f'    <rect x="{dx}" y="{dy}" width="{dw}" height="{dh}" rx="{max(1, round(dw * 0.25))}" {attr}/>')

    if ox or oy:
        lines.append("  </g>")
    lines.append("</svg>\n")
    return "\n".join(lines)


def build_mono_svg(masks, W, H, fill_hex, pad_square=True, pad_frac=0.03):
    """Combine all layers into a single bold monochrome vector icon."""
    union = Image.new("L", (W, H), 0)
    upx = union.load()
    mpxs = [masks[k].load() for k in ("silver", "cobalt", "sky", "navy")]
    for y in range(H):
        for x in range(W):
            if mpxs[0][x, y] or mpxs[1][x, y] or mpxs[2][x, y] or mpxs[3][x, y]:
                upx[x, y] = 255
    transform, paths = potrace_mask(union, turdsize=16, alphamax=0.95, opttolerance=0.16)
    side = max(W, H) if pad_square else W
    pad = round(side * pad_frac) if pad_square else 0
    vb_w = (side + pad * 2) if pad_square else W
    vb_h = (side + pad * 2) if pad_square else H
    ox = round((vb_w - W) / 2) if pad_square else 0
    oy = round((vb_h - H) / 2) if pad_square else 0
    d_all = " ".join(paths)
    return (
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {vb_w} {vb_h}" width="{vb_w}" height="{vb_h}" shape-rendering="geometricPrecision">\n'
        f'  <title>SWK Properties</title>\n'
        f'  <g transform="translate({ox},{oy})">\n'
        f'    <g transform="{transform}" fill="{fill_hex}" stroke="none">\n'
        f'      <path d="{d_all}"/>\n'
        f'    </g>\n'
        f'  </g>\n'
        f'</svg>\n'
    )


def extract_3d_transparent(src_jpg, out_png):
    """Flood-fill remove pure white exterior background from isolated 3D emblem render,
    producing a razor-sharp anti-aliased transparent RGBA 3D emblem."""
    from collections import deque
    im = Image.open(src_jpg).convert("RGBA")
    W, H = im.size
    px = im.load()

    # BFS flood-fill from outer border through near-white pixels
    visited = [[False] * W for _ in range(H)]
    bg = [[False] * W for _ in range(H)]
    q = deque()
    for x in range(W):
        for y in (0, H - 1):
            r, g, b, _ = px[x, y]
            if min(r, g, b) > 235:
                visited[y][x] = True
                bg[y][x] = True
                q.append((x, y))
    for y in range(H):
        for x in (0, W - 1):
            if not visited[y][x]:
                r, g, b, _ = px[x, y]
                if min(r, g, b) > 235:
                    visited[y][x] = True
                    bg[y][x] = True
                    q.append((x, y))

    while q:
        x, y = q.popleft()
        for nx, ny in ((x + 1, y), (x - 1, y), (x, y + 1), (x, y - 1)):
            if 0 <= nx < W and 0 <= ny < H and not visited[ny][nx]:
                r, g, b, _ = px[nx, ny]
                # Low saturation & bright = background white
                if min(r, g, b) > 228 and (max(r, g, b) - min(r, g, b)) < 16:
                    visited[ny][nx] = True
                    bg[ny][nx] = True
                    q.append((nx, ny))

    # Also remove pure white interior cutouts (spaces between tower stripes / under arch)
    # where pixels are extremely bright & neutral white (min > 244, sat < 8)
    for y in range(H):
        for x in range(W):
            if bg[y][x]:
                px[x, y] = (0, 0, 0, 0)
            else:
                r, g, b, _ = px[x, y]
                if min(r, g, b) > 245 and (max(r, g, b) - min(r, g, b)) < 7:
                    px[x, y] = (0, 0, 0, 0)

    # Soft feather 1px boundary pixels that touch transparent background
    alpha = im.getchannel("A")
    apx = alpha.load()
    for y in range(1, H - 1):
        for x in range(1, W - 1):
            if apx[x, y] == 255:
                r, g, b, _ = px[x, y]
                lum = 0.3 * r + 0.59 * g + 0.11 * b
                if lum > 215 and (max(r, g, b) - min(r, g, b)) < 18:
                    # Check if bordering transparent
                    if apx[x - 1, y] == 0 or apx[x + 1, y] == 0 or apx[x, y - 1] == 0 or apx[x, y + 1] == 0:
                        a_new = max(0, min(255, round((248 - lum) * 7.5)))
                        px[x, y] = (r, g, b, a_new)

    # Tightly crop to non-transparent bounding box
    bbox = im.getchannel("A").point(lambda v: 255 if v > 12 else 0).getbbox()
    if bbox:
        im = im.crop(bbox)
    im.save(out_png, "PNG", optimize=True)
    return im.size


def main():
    raw = Image.open(SRC_LOGO).convert("RGB")
    # Crop tightly to artwork with 8px margin before 4x Lanczos upscaling
    # Known full bbox: (22, 25, 1002, 548), emblem: x=22..345, divider: x=404..411
    crop_box = (16, 18, 1010, 556)
    cropped = raw.crop(crop_box)
    SCALE = 4
    up = cropped.resize((cropped.width * SCALE, cropped.height * SCALE), Image.LANCZOS)
    W, H = up.size
    print(f"Upscaled full lockup: {W} x {H}")

    # Locate exact divider bounds in cropped+scaled coordinates
    # Original divider x=404..411 -> cropped x=388..395 -> scaled x=1552..1580
    # Find exact vertical extent of divider line
    px = up.load()
    div_x0, div_x1 = (402 - crop_box[0]) * SCALE, (414 - crop_box[0]) * SCALE
    div_ys = []
    div_xs = []
    for y in range(H):
        for x in range(div_x0, div_x1):
            r, g, b = px[x, y]
            if min(r, g, b) < 200:
                div_ys.append(y)
                div_xs.append(x)
    dx = min(div_xs)
    dw = max(div_xs) - dx + 1
    dy = min(div_ys)
    dh = max(div_ys) - dy + 1
    print(f"Exact divider rect: x={dx}, y={dy}, w={dw}, h={dh}")

    # Classify full lockup (excluding divider region so divider is a pure geometric <rect>)
    masks_full = classify_pixels(up, skip_divider_x=(div_x0, div_x1))

    # Build Master Horizontal SVGs (Light & Dark)
    svg_light = build_layered_svg(masks_full, W, H, PALETTE_LIGHT, divider_rect=(dx, dy, dw, dh))
    svg_dark = build_layered_svg(masks_full, W, H, PALETTE_DARK, divider_rect=(dx, dy, dw, dh))
    open(os.path.join(OUT_DIR, "swk-logo-light.svg"), "w", encoding="utf8").write(svg_light)
    open(os.path.join(OUT_DIR, "swk-logo-dark.svg"), "w", encoding="utf8").write(svg_dark)

    # Extract tight Emblem-only region (x = 0 .. 348 - crop_box[0] scaled)
    em_w = (352 - crop_box[0]) * SCALE
    # Find exact tight bbox of emblem across all 4 masks
    em_bbox = None
    for k in COLORS:
        b = masks_full[k].crop((0, 0, em_w, H)).getbbox()
        if b:
            em_bbox = b if em_bbox is None else (
                min(em_bbox[0], b[0]), min(em_bbox[1], b[1]),
                max(em_bbox[2], b[2]), max(em_bbox[3], b[3])
            )
    ew = em_bbox[2] - em_bbox[0]
    eh = em_bbox[3] - em_bbox[1]
    print(f"Exact emblem bbox: {em_bbox} ({ew} x {eh})")
    masks_emblem = {k: masks_full[k].crop(em_bbox) for k in COLORS}

    # Build Emblem Vector SVGs (Light, Dark, Favicon Transparent Dark-Bold, Mono Navy, Mono White)
    svg_icon_light = build_layered_svg(masks_emblem, ew, eh, PALETTE_LIGHT, pad_square=True, pad_frac=0.04)
    svg_icon_dark = build_layered_svg(masks_emblem, ew, eh, PALETTE_DARK, pad_square=True, pad_frac=0.04)

    # Favicon: slightly bolded (1px extra dilation on navy & silver so thin tower ribs & arch pop at 16px!)
    masks_fav = {
        "navy": masks_emblem["navy"].filter(ImageFilter.MaxFilter(5)),
        "cobalt": masks_emblem["cobalt"].filter(ImageFilter.MaxFilter(3)),
        "sky": masks_emblem["sky"],
        "silver": masks_emblem["silver"].filter(ImageFilter.MaxFilter(5)),
    }
    # Adaptive transparent SVG favicon (dark & bold on light tabs, crisp white/blue on dark tabs!)
    svg_favicon_adaptive = build_layered_svg(
        masks_fav, ew, eh, PALETTE_FAVICON_LIGHT,
        css_dark_palette=PALETTE_FAVICON_DARK,
        pad_square=True, pad_frac=0.02,
    )
    # Static dark-bold transparent SVG for rasterizing PNG & ICO favicons (always dark & bold, no background!)
    svg_favicon_static = build_layered_svg(
        masks_fav, ew, eh, PALETTE_FAVICON_LIGHT,
        pad_square=True, pad_frac=0.02,
    )
    svg_mono_navy = build_mono_svg(masks_emblem, ew, eh, "#0B2545", pad_square=True, pad_frac=0.04)
    svg_mono_white = build_mono_svg(masks_emblem, ew, eh, "#FFFFFF", pad_square=True, pad_frac=0.04)

    open(os.path.join(OUT_DIR, "swk-icon-light.svg"), "w", encoding="utf8").write(svg_icon_light)
    open(os.path.join(OUT_DIR, "swk-icon-dark.svg"), "w", encoding="utf8").write(svg_icon_dark)
    open(os.path.join(OUT_DIR, "favicon.svg"), "w", encoding="utf8").write(svg_favicon_adaptive)
    open(os.path.join(OUT_DIR, "favicon-static.svg"), "w", encoding="utf8").write(svg_favicon_static)
    open(os.path.join(OUT_DIR, "swk-icon-mono-navy.svg"), "w", encoding="utf8").write(svg_mono_navy)
    open(os.path.join(OUT_DIR, "swk-icon-mono-white.svg"), "w", encoding="utf8").write(svg_mono_white)

    # Build Stacked Logo SVG (Emblem centered above SWK PROPERTIES wordmark)
    wm_x0 = (455 - crop_box[0]) * SCALE
    wm_bbox = None
    for k in COLORS:
        b = masks_full[k].crop((wm_x0, 0, W, H)).getbbox()
        if b:
            b_abs = (b[0] + wm_x0, b[1], b[2] + wm_x0, b[3])
            wm_bbox = b_abs if wm_bbox is None else (
                min(wm_bbox[0], b_abs[0]), min(wm_bbox[1], b_abs[1]),
                max(wm_bbox[2], b_abs[2]), max(wm_bbox[3], b_abs[3])
            )
    ww = wm_bbox[2] - wm_bbox[0]
    wh = wm_bbox[3] - wm_bbox[1]
    print(f"Exact wordmark bbox: {wm_bbox} ({ww} x {wh})")
    # Compose stacked masks into square 3200x3200 canvas
    S = 3200
    masks_stacked = {k: Image.new("L", (S, S), 0) for k in COLORS}
    em_scale = 1750 / eh
    em_tw, em_th = round(ew * em_scale), round(eh * em_scale)
    wm_scale = 2600 / ww
    wm_tw, wm_th = round(ww * wm_scale), round(wh * wm_scale)
    em_ox = round((S - em_tw) / 2)
    em_oy = 190
    wm_ox = round((S - wm_tw) / 2)
    wm_oy = em_oy + em_th + 160
    for k in COLORS:
        e_part = masks_emblem[k].resize((em_tw, em_th), Image.NEAREST)
        w_part = masks_full[k].crop(wm_bbox).resize((wm_tw, wm_th), Image.NEAREST)
        masks_stacked[k].paste(e_part, (em_ox, em_oy))
        masks_stacked[k].paste(w_part, (wm_ox, wm_oy))
    open(os.path.join(OUT_DIR, "swk-logo-stacked-light.svg"), "w", encoding="utf8").write(
        build_layered_svg(masks_stacked, S, S, PALETTE_LIGHT)
    )
    open(os.path.join(OUT_DIR, "swk-logo-stacked-dark.svg"), "w", encoding="utf8").write(
        build_layered_svg(masks_stacked, S, S, PALETTE_DARK)
    )

    # Extract transparent 3D emblem PNG from isolated 3D render
    sz3d = extract_3d_transparent(ICON_3D_ISO, os.path.join(OUT_DIR, "swk-3d-emblem-transparent.png"))
    print("Extracted 3D transparent emblem:", sz3d)
    print("Master SVGs generated in", OUT_DIR)


if __name__ == "__main__":
    main()
