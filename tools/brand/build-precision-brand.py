#!/usr/bin/env python3
"""
SWK Properties — Precision Corporate Vector & Studio 3D Brand Engine (v9).

Generates world-class, zero-blur corporate brand assets from the official
SWK Properties Emirates Towers + S-Ribbon master mark:
  1. Pure mathematical architectural towers, spires, mullions, double arch &
     inner triangle pinnacle (zero JPEG Potrace wobble, cleanly clipped inside ribbon).
  2. Ultra-smooth low-node cubic-Bezier S-ribbon layers isolated from the
     official master mark (100% faithful sweep, silky edges).
  3. True OpenType mathematical font outlines via fontTools:
       - SWK:        EBGaramond12-Bold.otf  (exact classical luxury serif)
       - PROPERTIES: Montserrat-Bold / ExtraBold (exact wide-tracked geometric)
  4. Compact UI-scale viewBoxes (never 3976px rasterization traps!) with:
       - Master Corporate Lockups (Hero, Footer, Print, Brand Kit)
       - Optical Header Lockups (engineered for 44-52px Windows/Retina navbars)
       - Optically-Bold Transparent Favicons (64x64 micro-grid, zero background,
         bold dark structure + dark-tab media query reversal, crisp at 16x16)
       - Studio 3D Vector-Engineered App Icons (rendered at 4096x4096 -> Lanczos
         PNGs: zero AI blur, sculpted sapphire/chrome bevels, specular rim & AO shadow).
  5. Inline React <SwkLogo /> & <SwkEmblem /> component (SwkBrand.tsx) so web
     headers, footers, login & hero cards render directly via GPU Skia vectors.
"""

import json
import math
import os
import re
import subprocess
import sys
import tempfile
import xml.etree.ElementTree as ET

import numpy as np
from PIL import Image, ImageEnhance
from scipy import ndimage
from fontTools.ttLib import TTFont
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.boundsPen import BoundsPen
from fontTools.pens.transformPen import TransformPen

SRC_IMG = '/home/antigravity/upload/Gemini_Generated_Image_ihyno2ihyno2ihyn.jpg'
FONT_SERIF = '/usr/share/fonts/opentype/ebgaramond/EBGaramond12-Bold.otf'
FONT_SANS_BOLD = '/usr/share/fonts/opentype/montserrat/Montserrat-Bold.otf'
FONT_SANS_XBOLD = '/usr/share/fonts/opentype/montserrat/Montserrat-ExtraBold.otf'

# Official SWK Corporate Palette
C_NAVY = '#0B2545'
C_COBALT = '#1074CA'
C_SKY = '#5AC3FD'
C_PLATINUM = '#8896A3'
C_WHITE = '#FFFFFF'


def trace_mask_to_svg_paths(mask_bool: np.ndarray, scale_x: float, scale_y: float,
                            tx: float = 0.0, ty: float = 0.0,
                            turdsize: int = 300, opttolerance: float = 0.85,
                            alphamax: float = 1.25) -> str:
    """Trace a binary mask with potrace and return clean normalized SVG path data."""
    h, w = mask_bool.shape
    img_arr = np.where(mask_bool, 0, 255).astype(np.uint8)
    with tempfile.TemporaryDirectory() as td:
        pbm = os.path.join(td, 'm.pbm')
        svg = os.path.join(td, 'm.svg')
        Image.fromarray(img_arr, mode='L').convert('1').save(pbm)
        subprocess.run([
            'potrace', pbm, '-s', '-o', svg,
            '--turdsize', str(turdsize),
            '--alphamax', str(alphamax),
            '--opttolerance', str(opttolerance),
        ], check=True)
        tree = ET.parse(svg)
        root = tree.getroot()
        ns = {'svg': 'http://www.w3.org/2000/svg'}
        g = root.find('svg:g', ns)
        if g is None:
            return ''
        out_ds = []
        for p in g.findall('svg:path', ns):
            d = p.attrib.get('d', '')
            if d:
                out_ds.append(transform_potrace_path(d, h, scale_x, scale_y, tx, ty))
        return ' '.join(out_ds)


def transform_potrace_path(d: str, img_h: int, sx: float, sy: float, tx: float, ty: float) -> str:
    tokens = re.findall(r'[MmLlCcZz]|[-+]?\d*\.?\d+', d)
    out = []
    i = 0
    cmd = None

    def fmt(v: float) -> str:
        s = f'{v:.2f}'
        if '.' in s:
            s = s.rstrip('0').rstrip('.')
        return s or '0'

    while i < len(tokens):
        tok = tokens[i]
        if tok in 'MmLlCcZz':
            cmd = tok
            i += 1
            if cmd in 'Zz':
                out.append('Z')
                continue
        if cmd == 'M':
            x = float(tokens[i]) * 0.1 * sx + tx
            y = (img_h - float(tokens[i + 1]) * 0.1) * sy + ty
            out.append(f'M{fmt(x)} {fmt(y)}')
            i += 2
            cmd = 'L'
        elif cmd == 'm':
            dx = float(tokens[i]) * 0.1 * sx
            dy = -float(tokens[i + 1]) * 0.1 * sy
            out.append(f'm{fmt(dx)} {fmt(dy)}')
            i += 2
            cmd = 'l'
        elif cmd == 'L':
            x = float(tokens[i]) * 0.1 * sx + tx
            y = (img_h - float(tokens[i + 1]) * 0.1) * sy + ty
            out.append(f'L{fmt(x)} {fmt(y)}')
            i += 2
        elif cmd == 'l':
            dx = float(tokens[i]) * 0.1 * sx
            dy = -float(tokens[i + 1]) * 0.1 * sy
            out.append(f'l{fmt(dx)} {fmt(dy)}')
            i += 2
        elif cmd == 'c':
            coords = [float(tokens[i + k]) for k in range(6)]
            vals = [
                coords[0] * 0.1 * sx, -coords[1] * 0.1 * sy,
                coords[2] * 0.1 * sx, -coords[3] * 0.1 * sy,
                coords[4] * 0.1 * sx, -coords[5] * 0.1 * sy,
            ]
            out.append('c' + ' '.join(fmt(v) for v in vals))
            i += 6
        elif cmd == 'C':
            coords = [float(tokens[i + k]) for k in range(6)]
            vals = [
                coords[0] * 0.1 * sx + tx, (img_h - coords[1] * 0.1) * sy + ty,
                coords[2] * 0.1 * sx + tx, (img_h - coords[3] * 0.1) * sy + ty,
                coords[4] * 0.1 * sx + tx, (img_h - coords[5] * 0.1) * sy + ty,
            ]
            out.append('C' + ' '.join(fmt(v) for v in vals))
            i += 6
        else:
            i += 1
    return ''.join(out)


def extract_smooth_ribbon_paths(target_h: float = 200.0):
    im = Image.open(SRC_IMG).convert('RGB')
    x0, y0, x1, y1 = 20, 24, 346, 550
    crop = im.crop((x0, y0, x1, y1))
    S = 4
    big = crop.resize((crop.width * S, crop.height * S), Image.Resampling.LANCZOS)
    arr = np.array(big, dtype=np.int16)
    R, G, B = arr[:, :, 0], arr[:, :, 1], arr[:, :, 2]
    H, W = R.shape

    lum = (R * 299 + G * 587 + B * 114) // 1000
    is_white = (R > 236) & (G > 236) & (B > 236)
    chroma = B - R

    sky_raw = (~is_white) & (chroma > 48) & (G > 148) & (B > 205)
    cobalt_raw = (~is_white) & (~sky_raw) & (chroma > 45) & (B > 110)
    navy_core = (~is_white) & (~sky_raw) & (~cobalt_raw) & (lum < 100)
    navy_dil = ndimage.binary_dilation(navy_core, iterations=6)
    silver_raw = (~is_white) & (~sky_raw) & (~cobalt_raw) & (~navy_core) & (~navy_dil) & (np.abs(B - R) < 42) & (lum < 215)
    navy_raw = (~is_white) & (~sky_raw) & (~cobalt_raw) & (~silver_raw) & (lum < 185)

    # 1) Sky highlight: single giant S-ribbon sweep
    lbl, n = ndimage.label(sky_raw)
    sizes = ndimage.sum(sky_raw, lbl, range(1, n + 1))
    sky_clean = np.zeros_like(sky_raw)
    for idx, sz in enumerate(sizes, 1):
        if sz > 15000:
            sky_clean |= (lbl == idx)
    sky_clean = ndimage.binary_closing(sky_clean, iterations=2)
    sky_clean = ndimage.binary_opening(sky_clean, iterations=1)

    # 2) Cobalt S-ribbon body (excluding left crown)
    yy, xx = np.mgrid[0:H, 0:W]
    left_crown_zone = (yy < 150 * S) & (xx >= 75 * S) & (xx <= 162 * S)
    cobalt_no_crown = cobalt_raw & (~left_crown_zone)
    lbl_c, n_c = ndimage.label(cobalt_no_crown)
    sizes_c = ndimage.sum(cobalt_no_crown, lbl_c, range(1, n_c + 1))
    cobalt_ribbon = np.zeros_like(cobalt_raw)
    for idx, sz in enumerate(sizes_c, 1):
        if sz > 25000:
            cobalt_ribbon |= (lbl_c == idx)
    ribbon_color_union = ndimage.binary_closing(cobalt_ribbon | sky_clean, iterations=3)

    # 3) Navy outer shell of the S-ribbon (strictly excluding arch & tower mullions)
    ribbon_zone = ndimage.binary_dilation(ribbon_color_union, iterations=28)
    bottom_left_zone = (xx < 120 * S) & (yy > 265 * S)
    arch_inner = ((xx - 159.5 * S) ** 2 + (yy - 444.0 * S) ** 2 < (56.5 * S) ** 2) | (
        (xx >= 103.0 * S) & (xx <= 216.0 * S) & (yy >= 444.0 * S)
    )
    ribbon_tight_border = ndimage.binary_dilation(ribbon_color_union, iterations=12)
    left_mullion_box = (xx >= 82 * S) & (xx <= 160 * S) & (yy >= 148 * S) & (yy <= 415 * S) & (~ribbon_tight_border)
    right_mullion_box = (xx >= 165 * S) & (xx <= 245 * S) & (yy >= 230 * S) & (yy <= 415 * S) & (~ribbon_tight_border)

    navy_ribbon_raw = navy_raw & (ribbon_zone | bottom_left_zone) & (~arch_inner) & (~left_mullion_box) & (~right_mullion_box)
    ribbon_silhouette = ribbon_color_union | navy_ribbon_raw
    ribbon_silhouette = ndimage.binary_closing(ribbon_silhouette, iterations=5)
    ribbon_silhouette = ndimage.binary_opening(ribbon_silhouette, iterations=3)

    lbl_s, n_s = ndimage.label(ribbon_silhouette)
    sizes_s = ndimage.sum(ribbon_silhouette, lbl_s, range(1, n_s + 1))
    ribbon_shell = np.zeros_like(ribbon_silhouette)
    for idx, sz in enumerate(sizes_s, 1):
        if sz > 15000:
            ribbon_shell |= (lbl_s == idx)

    def smooth_mask(m, sigma=2.2):
        return ndimage.gaussian_filter(m.astype(np.float32), sigma=sigma) > 0.48

    ribbon_shell_sm = smooth_mask(ribbon_shell, sigma=2.2)
    ribbon_cobalt_sm = smooth_mask(ribbon_color_union, sigma=2.0) & ribbon_shell_sm
    ribbon_sky_sm = smooth_mask(sky_clean, sigma=2.0) & ribbon_cobalt_sm

    scale = target_h / H
    emblem_w = W * scale

    d_shell = trace_mask_to_svg_paths(ribbon_shell_sm, scale, scale, turdsize=600, opttolerance=1.2, alphamax=1.25)
    d_cobalt = trace_mask_to_svg_paths(ribbon_cobalt_sm, scale, scale, turdsize=500, opttolerance=1.1, alphamax=1.25)
    d_sky = trace_mask_to_svg_paths(ribbon_sky_sm, scale, scale, turdsize=400, opttolerance=1.0, alphamax=1.25)

    return {
        'w': emblem_w,
        'h': target_h,
        'orig_w': crop.width,
        'orig_h': crop.height,
        'px_scale': target_h / crop.height,
        'shell': d_shell,
        'cobalt': d_cobalt,
        'sky': d_sky,
    }


def build_emblem_svg_group(ribbon: dict, mode: str = 'light', detail: str = 'master') -> str:
    k = ribbon['px_scale']

    def cx(orig_x): return (orig_x - 20.0) * k
    def cy(orig_y): return (orig_y - 24.0) * k
    def f(v): return f'{v:.2f}'.rstrip('0').rstrip('.') if '.' in f'{v:.2f}' else f'{v:.2f}'

    if mode == 'light':
        c_navy, c_cobalt, c_sky, c_plat = C_NAVY, C_COBALT, C_SKY, C_PLATINUM
        c_left_bar, c_right_bar, c_right_edge = C_NAVY, C_COBALT, C_PLATINUM
        c_arch_outer_cap, c_arch, c_tri = C_NAVY, C_PLATINUM, C_NAVY
    elif mode == 'dark':
        # Rich luminous royal sapphire shell on dark backgrounds so bottom-left swoop stays bold & solid!
        c_navy, c_cobalt, c_sky, c_plat = '#134987', '#1C8EF0', '#70D1FF', '#CBD8E6'
        c_left_bar, c_right_bar, c_right_edge = '#FFFFFF', '#5AC3FD', '#CBD8E6'
        c_arch_outer_cap, c_arch, c_tri = '#FFFFFF', '#CBD8E6', '#FFFFFF'
    elif mode == 'favicon':
        c_navy, c_cobalt, c_sky, c_plat = 'var(--n,#041328)', 'var(--c,#0A5EC2)', 'var(--k,#30B2FF)', 'var(--p,#4B6075)'
        c_left_bar, c_right_bar, c_right_edge = 'var(--n,#041328)', 'var(--c,#0A5EC2)', 'var(--p,#4B6075)'
        c_arch_outer_cap, c_arch, c_tri = 'var(--n,#041328)', 'var(--p,#4B6075)', 'var(--n,#041328)'
    elif mode == 'favicon_static':
        c_navy, c_cobalt, c_sky, c_plat = '#041328', '#0A5EC2', '#30B2FF', '#4B6075'
        c_left_bar, c_right_bar, c_right_edge = '#041328', '#0A5EC2', '#4B6075'
        c_arch_outer_cap, c_arch, c_tri = '#041328', '#4B6075', '#041328'
    elif mode == 'mono_navy':
        c_navy = c_cobalt = c_sky = c_plat = c_left_bar = c_right_bar = c_right_edge = c_arch_outer_cap = c_arch = c_tri = C_NAVY
    else:  # mono_white
        c_navy = c_cobalt = c_sky = c_plat = c_left_bar = c_right_bar = c_right_edge = c_arch_outer_cap = c_arch = c_tri = C_WHITE

    parts = []

    # ── 1. LEFT EMIRATES TOWER (boldened spires at micro favicon size so spire NEVER ghosts!) ──
    if detail == 'micro':
        # Bold thickened spire & architectural tower silhouette engineered for 16x16 Chrome tabs!
        left_crown_pts = [
            (96, 20), (112, 20), (115, 62), (124, 72),
            (124, 98), (180, 168), (96, 168),
        ]
    else:
        left_crown_pts = [
            (100, 26), (105, 26), (107, 64), (114, 72),
            (114, 102), (178, 170), (100, 170),
        ]
    pts_str = ' '.join(f'{f(cx(x))},{f(cy(y))}' for x, y in left_crown_pts)
    parts.append(f'<polygon points="{pts_str}" fill="{c_cobalt}"/>')

    # Left tower vertical mullions — trimmed strictly inside the ribbon/arch envelope (ZERO poking tails!)
    if detail == 'master':
        left_bars = [
            (100.0, 5.2, 444),
            (112.1, 5.2, 446),
            (124.2, 5.2, 434),
            (136.3, 5.2, 412),
            (148.4, 5.2, 398),
            (160.5, 5.2, 392),
            (172.6, 5.4, 390),
        ]
    elif detail == 'nav':
        left_bars = [
            (100.0, 8.6, 444),
            (117.5, 8.6, 442),
            (135.0, 8.6, 414),
            (152.5, 8.6, 396),
            (170.0, 8.6, 390),
        ]
    else:  # micro (16-32px favicon: bold solid dark structure, unmistakable!)
        left_bars = [
            (98.0, 22.0, 442),
            (131.0, 20.0, 414),
            (162.0, 18.0, 392),
        ]

    for bx, bw, by_end in left_bars:
        parts.append(
            f'<rect x="{f(cx(bx))}" y="{f(cy(168))}" width="{f(bw*k)}" height="{f((by_end-168)*k)}" fill="{c_left_bar}"/>'
        )

    # ── 2. RIGHT EMIRATES TOWER ──
    if detail == 'micro':
        right_crown_pts = [
            (250, 120), (264, 120), (264, 255), (186, 255),
            (246, 174), (248, 150),
        ]
    else:
        right_crown_pts = [
            (256.5, 127), (260.5, 127), (260.5, 255), (188, 255),
            (253.5, 178), (255.5, 156),
        ]
    pts_r = ' '.join(f'{f(cx(x))},{f(cy(y))}' for x, y in right_crown_pts)
    parts.append(f'<polygon points="{pts_r}" fill="{c_plat}"/>')

    if detail == 'master':
        right_bars = [
            (188.5, 5.2, 392, c_right_bar),
            (200.0, 5.2, 398, c_right_bar),
            (211.5, 5.2, 408, c_right_bar),
            (223.0, 5.2, 424, c_right_bar),
            (234.5, 5.2, 442, c_right_bar),
            (245.5, 5.2, 446, c_right_edge),
            (255.5, 5.0, 434, c_right_edge),
        ]
    elif detail == 'nav':
        right_bars = [
            (189.0, 8.6, 392, c_right_bar),
            (206.5, 8.6, 402, c_right_bar),
            (224.0, 8.6, 424, c_right_bar),
            (241.5, 8.6, 444, c_right_edge),
            (254.0, 6.6, 432, c_right_edge),
        ]
    else:  # micro
        right_bars = [
            (190.0, 18.0, 396, c_right_bar),
            (220.0, 18.0, 424, c_right_bar),
            (246.0, 18.0, 434, c_right_edge),
        ]

    for bx, bw, by_end, col in right_bars:
        parts.append(
            f'<rect x="{f(cx(bx))}" y="{f(cy(254))}" width="{f(bw*k)}" height="{f((by_end-254)*k)}" fill="{col}"/>'
        )

    # ── 3. SWEEPING 3-TONE GLOSSY S-RIBBON ──
    if mode == 'dark':
        parts.append(f'<path d="{ribbon["shell"]}" fill="{c_navy}" stroke="#B8E3FF" stroke-width="{f(2.4*k)}" stroke-linejoin="round"/>')
        parts.append(f'<path d="{ribbon["cobalt"]}" fill="{c_cobalt}"/>')
        parts.append(f'<path d="{ribbon["sky"]}" fill="{c_sky}"/>')
    elif mode in ('mono_navy', 'mono_white'):
        parts.append(f'<path d="{ribbon["shell"]}" fill="{c_navy}"/>')
    elif detail == 'micro':
        # Extra-crisp bold dark outline on micro favicon so S-ribbon pops sharply at 16x16!
        parts.append(f'<path d="{ribbon["shell"]}" fill="{c_navy}" stroke="{c_navy}" stroke-width="{f(7.5*k)}" stroke-linejoin="round"/>')
        parts.append(f'<path d="{ribbon["cobalt"]}" fill="{c_cobalt}"/>')
        parts.append(f'<path d="{ribbon["sky"]}" fill="{c_sky}"/>')
    else:
        parts.append(f'<path d="{ribbon["shell"]}" fill="{c_navy}"/>')
        parts.append(f'<path d="{ribbon["cobalt"]}" fill="{c_cobalt}"/>')
        parts.append(f'<path d="{ribbon["sky"]}" fill="{c_sky}"/>')

    # ── 4. BASE CONCENTRIC DOUBLE ARCH + INNER TRIANGLE PINNACLE ──
    acx, acy, base_y = cx(179.5), cy(468.0), cy(547.0)

    def arch_stroke_path(r_orig):
        r = r_orig * k
        return f'M{f(acx-r)} {f(base_y)} L{f(acx-r)} {f(acy)} A{f(r)} {f(r)} 0 0 1 {f(acx+r)} {f(acy)} L{f(acx+r)} {f(base_y)}'

    if detail == 'micro':
        # Single super-bold dark arch + bold dark pinnacle triangle (clean silhouette at 16x16, zero grey mud!)
        parts.append(f'<path d="{arch_stroke_path(47.0)}" fill="none" stroke="{c_arch_outer_cap}" stroke-width="{f(17.0*k)}" stroke-linecap="butt"/>')
        tri_pts = f'{f(cx(179.5))},{f(cy(454))} {f(cx(205.5))},{f(cy(547))} {f(cx(153.5))},{f(cy(547))}'
        parts.append(f'<polygon points="{tri_pts}" fill="{c_tri}"/>')
    else:
        # Outer dark navy arch crown cap
        r_cap = 55.5 * k
        x_l = acx - r_cap * math.cos(math.radians(12))
        y_l = acy - r_cap * math.sin(math.radians(12))
        x_r = acx + r_cap * math.cos(math.radians(12))
        y_r = acy - r_cap * math.sin(math.radians(12))
        cap_sw = (7.2 if detail == 'master' else 8.8) * k
        parts.append(
            f'<path d="M{f(x_l)} {f(y_l)} A{f(r_cap)} {f(r_cap)} 0 0 1 {f(x_r)} {f(y_r)}" '
            f'fill="none" stroke="{c_arch_outer_cap}" stroke-width="{f(cap_sw)}" stroke-linecap="round"/>'
        )
        sw_out = (8.2 if detail == 'master' else 9.6) * k
        sw_in = (6.8 if detail == 'master' else 8.2) * k
        parts.append(f'<path d="{arch_stroke_path(45.5)}" fill="none" stroke="{c_arch}" stroke-width="{f(sw_out)}"/>')
        parts.append(f'<path d="{arch_stroke_path(32.0)}" fill="none" stroke="{c_arch}" stroke-width="{f(sw_in)}"/>')
        tri_pts = f'{f(cx(179.5))},{f(cy(458))} {f(cx(202.5))},{f(cy(547))} {f(cx(156.5))},{f(cy(547))}'
        parts.append(f'<polygon points="{tri_pts}" fill="{c_tri}"/>')

    return '\n'.join(parts)


def font_text_to_single_path(font_path: str, text: str, target_cap_h: float,
                             target_width: float = None, tracking_em: float = 0.04,
                             origin_x: float = 0.0, baseline_y: float = 0.0):
    font = TTFont(font_path)
    cmap = font.getBestCmap()
    glyph_set = font.getGlyphSet()
    hmtx = font['hmtx'].metrics
    upm = font['head'].unitsPerEm

    ref_ch = 'W' if 'W' in text else 'E'
    bp = BoundsPen(glyph_set)
    glyph_set[cmap[ord(ref_ch)]].draw(bp)
    cap_h = bp.bounds[3] - bp.bounds[1]
    scale = target_cap_h / cap_h

    glyphs = []
    for ch in text:
        gname = cmap[ord(ch)]
        b = BoundsPen(glyph_set)
        glyph_set[gname].draw(b)
        adv = hmtx[gname][0]
        glyphs.append((gname, adv, b.bounds))

    raw_adv_sum = sum(g[1] for g in glyphs[:-1])
    first_left = glyphs[0][2][0]
    last_right = glyphs[-1][2][2]
    natural_visual_w = (raw_adv_sum + last_right - first_left) * scale

    if target_width is not None and len(text) > 1:
        extra_per_gap = (target_width - natural_visual_w) / (len(text) - 1)
    else:
        extra_per_gap = tracking_em * upm * scale

    all_cmds = []
    cur_x = origin_x - first_left * scale
    for i, (gname, adv, b) in enumerate(glyphs):
        svg_pen = SVGPathPen(glyph_set)
        t_pen = TransformPen(svg_pen, (scale, 0, 0, -scale, cur_x, baseline_y))
        glyph_set[gname].draw(t_pen)
        d = svg_pen.getCommands()
        if d:
            d_compact = re.sub(r'-?\d+\.\d+', lambda m: f'{float(m.group(0)):.2f}'.rstrip('0').rstrip('.'), d)
            all_cmds.append(d_compact)
        cur_x += adv * scale + extra_per_gap

    final_w = (cur_x - extra_per_gap) - origin_x + (last_right - glyphs[-1][1]) * scale
    return ''.join(all_cmds), final_w, target_cap_h


def build_lockup_svg(ribbon: dict, variant: str = 'master', tone: str = 'light') -> tuple[str, dict]:
    c_swk = C_NAVY if tone == 'light' else C_WHITE
    c_prop = C_COBALT if tone == 'light' else C_SKY
    c_div = C_PLATINUM if tone == 'light' else '#7B95B0'

    if variant == 'master':
        vb_h = 210
        em_tx, em_ty = 4.0, 5.0
        em_scale = 1.0
        div_x, div_y, div_w, div_h = 148.0, 26.0, 3.0, 178.0
        text_x = 172.0
        swk_h = 86.0
        swk_base = 124.0
        prop_h = 28.0
        prop_base = 169.0
        swk_track = 0.052
        prop_font = FONT_SANS_BOLD
        detail = 'master'
    else:  # 'nav' — optically engineered for 44-52px headers & compact footers!
        vb_h = 174
        em_scale = 164.0 / ribbon['h']
        em_tx, em_ty = 2.0, 5.0
        div_x, div_y, div_w, div_h = 122.0, 15.0, 3.2, 148.0
        text_x = 144.0
        swk_h = 88.0
        swk_base = 107.0
        prop_h = 32.0
        prop_base = 153.0
        swk_track = 0.045
        prop_font = FONT_SANS_XBOLD
        detail = 'nav'

    emblem_inner = build_emblem_svg_group(ribbon, mode=tone, detail=detail)
    d_swk, swk_w, _ = font_text_to_single_path(
        FONT_SERIF, 'SWK', target_cap_h=swk_h, tracking_em=swk_track,
        origin_x=text_x, baseline_y=swk_base
    )
    d_prop, prop_w, _ = font_text_to_single_path(
        prop_font, 'PROPERTIES', target_cap_h=prop_h, target_width=swk_w,
        origin_x=text_x + 1.0, baseline_y=prop_base
    )
    vb_w = int(math.ceil(text_x + max(swk_w, prop_w) + 8))

    em_transform = f'translate({em_tx:.1f},{em_ty:.1f})' + (f' scale({em_scale:.4f})' if em_scale != 1.0 else '')

    svg = (
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {vb_w} {vb_h}" fill="none" role="img" aria-label="SWK Properties">\n'
        f'  <g transform="{em_transform}">\n{emblem_inner}\n  </g>\n'
        f'  <rect x="{div_x:.1f}" y="{div_y:.1f}" width="{div_w:.1f}" height="{div_h:.1f}" rx="1.2" fill="{c_div}"/>\n'
        f'  <path d="{d_swk}" fill="{c_swk}"/>\n'
        f'  <path d="{d_prop}" fill="{c_prop}"/>\n'
        f'</svg>\n'
    )
    meta = {
        'vb_w': vb_w, 'vb_h': vb_h,
        'em_transform': em_transform,
        'div': (div_x, div_y, div_w, div_h),
        'd_swk': d_swk, 'd_prop': d_prop,
    }
    return svg, meta


def build_stacked_svg(ribbon: dict, tone: str = 'light') -> str:
    c_swk = C_NAVY if tone == 'light' else C_WHITE
    c_prop = C_COBALT if tone == 'light' else C_SKY
    c_div = C_PLATINUM if tone == 'light' else '#7B95B0'

    vb_w, vb_h = 340, 356
    em_tx = (vb_w - ribbon['w']) / 2.0
    em_ty = 12.0
    emblem_inner = build_emblem_svg_group(ribbon, mode=tone, detail='master')

    _, swk_w, _ = font_text_to_single_path(FONT_SERIF, 'SWK', target_cap_h=72.0, tracking_em=0.06)
    swk_x = (vb_w - swk_w) / 2.0
    d_swk, swk_w, _ = font_text_to_single_path(FONT_SERIF, 'SWK', target_cap_h=72.0, tracking_em=0.06, origin_x=swk_x, baseline_y=302.0)
    d_prop, _, _ = font_text_to_single_path(FONT_SANS_BOLD, 'PROPERTIES', target_cap_h=24.0, target_width=swk_w + 4.0, origin_x=swk_x - 2.0, baseline_y=340.0)

    return (
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {vb_w} {vb_h}" fill="none" role="img" aria-label="SWK Properties">\n'
        f'  <g transform="translate({em_tx:.2f},{em_ty:.2f})">\n{emblem_inner}\n  </g>\n'
        f'  <rect x="{(vb_w-160)/2:.1f}" y="224" width="160" height="2.4" rx="1.2" fill="{c_div}" opacity="0.8"/>\n'
        f'  <path d="{d_swk}" fill="{c_swk}"/>\n'
        f'  <path d="{d_prop}" fill="{c_prop}"/>\n'
        f'</svg>\n'
    )


def build_square_emblem_svg(ribbon: dict, mode: str = 'light', detail: str = 'master', vb_size: int = 220, fill_ratio: float = 0.92) -> str:
    sc = (vb_size * fill_ratio) / ribbon['h']
    tx = (vb_size - ribbon['w'] * sc) / 2.0
    ty = (vb_size - ribbon['h'] * sc) / 2.0
    emblem_inner = build_emblem_svg_group(ribbon, mode=mode, detail=detail)
    return (
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {vb_size} {vb_size}" fill="none" role="img" aria-label="SWK Properties Emblem">\n'
        f'  <g transform="translate({tx:.2f},{ty:.2f}) scale({sc:.4f})">\n{emblem_inner}\n  </g>\n'
        f'</svg>\n'
    )


def build_favicon_svg(ribbon: dict, adaptive: bool = True) -> str:
    """
    Optically-engineered 64x64 transparent dark-and-bold favicon with ZERO background box!
    Gently widened (1.16x X) and 96% vertical fill with bold spires, bold S-ribbon contour,
    and crisp bold arch so at 16x16 & 32x32 in Windows Chrome tabs it pops boldly right next
    to GitHub, Google Maps, and Cloudflare!
    """
    vb = 64.0
    sy = (vb * 0.95) / ribbon['h']
    sx = sy * 1.18  # optical horizontal presence in square 16x16 Chrome tab!
    tx = (vb - ribbon['w'] * sx) / 2.0
    ty = (vb - ribbon['h'] * sy) / 2.0 + 0.5
    mode = 'favicon' if adaptive else 'favicon_static'
    emblem_inner = build_emblem_svg_group(ribbon, mode=mode, detail='micro')
    style = ''
    if adaptive:
        style = (
            '  <style>\n'
            '    :root{--n:#041328;--c:#0A5EC2;--k:#30B2FF;--p:#4B6075}\n'
            '    @media (prefers-color-scheme:dark){:root{--n:#FFFFFF;--c:#2196F3;--k:#7CD8FF;--p:#D0DEEC}}\n'
            '  </style>\n'
        )
    return (
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" fill="none">\n'
        f'{style}'
        f'  <g transform="translate({tx:.2f},{ty:.2f}) scale({sx:.4f},{sy:.4f})">\n{emblem_inner}\n  </g>\n'
        f'</svg>\n'
    )


def build_studio_3d_app_icon_svg(ribbon: dict, style: str = 'full') -> str:
    """
    Mathematically razor-sharp Studio 3D Sculpted App Icon (Apple iOS 18 / Linear grade).
    Uses optically-bold 5-bar columns, deep sculpted 3D extrusion bevels, luminous royal sapphire
    S-ribbon shell with bright chrome rim highlight (so the bottom-left swoop reads as solid 3D metal!),
    brushed platinum chrome arches, and anodized Midnight Navy studio radial backdrop.
    """
    k = ribbon['px_scale']
    def cx(orig_x): return (orig_x - 20.0) * k
    def cy(orig_y): return (orig_y - 24.0) * k
    def f(v): return f'{v:.2f}'.rstrip('0').rstrip('.') if '.' in f'{v:.2f}' else f'{v:.2f}'

    ratio = 0.64 if style == 'floating' else 0.78
    sc = (1024.0 * ratio) / ribbon['h']
    tx = (1024.0 - ribbon['w'] * sc) / 2.0
    ty = (1024.0 - ribbon['h'] * sc) / 2.0

    left_crown_pts = ' '.join(f'{f(cx(x))},{f(cy(y))}' for x, y in [
        (100, 26), (106, 26), (108, 64), (115, 72), (115, 102), (178, 170), (100, 170)
    ])
    right_crown_pts = ' '.join(f'{f(cx(x))},{f(cy(y))}' for x, y in [
        (255.5, 127), (260.5, 127), (260.5, 255), (188, 255), (253, 178), (255, 156)
    ])

    # Optically bold 5-bar architectural columns (razor-sharp at 48px, 64px, 192px & 1024px!)
    left_bars = [
        (100.0, 8.6, 444), (117.5, 8.6, 442), (135.0, 8.6, 414),
        (152.5, 8.6, 396), (170.0, 8.6, 390),
    ]
    right_bars = [
        (189.0, 8.6, 392, 'url(#gCobaltMetal)'),
        (206.5, 8.6, 402, 'url(#gCobaltMetal)'),
        (224.0, 8.6, 424, 'url(#gCobaltMetal)'),
        (241.5, 8.6, 444, 'url(#gChromeMetal)'),
        (254.0, 6.6, 432, 'url(#gChromeMetal)'),
    ]

    acx, acy, base_y = cx(179.5), cy(468.0), cy(547.0)
    def arch_path(r_orig):
        r = r_orig * k
        return f'M{f(acx-r)} {f(base_y)} L{f(acx-r)} {f(acy)} A{f(r)} {f(r)} 0 0 1 {f(acx+r)} {f(acy)} L{f(acx+r)} {f(base_y)}'

    tri_pts = f'{f(cx(179.5))},{f(cy(458))} {f(cx(203.0))},{f(cy(547))} {f(cx(156.0))},{f(cy(547))}'

    bars_svg = []
    for bx, bw, by_end in left_bars:
        bars_svg.append(f'<rect x="{f(cx(bx))}" y="{f(cy(169))}" width="{f(bw*k)}" height="{f((by_end-169)*k)}" fill="url(#gTowerWhite)"/>')
    for bx, bw, by_end, fill in right_bars:
        bars_svg.append(f'<rect x="{f(cx(bx))}" y="{f(cy(254))}" width="{f(bw*k)}" height="{f((by_end-254)*k)}" fill="{fill}"/>')

    emblem_3d = f'''
      <!-- Cast 3D Ambient-Occlusion Drop Shadow -->
      <g transform="translate(4.5, 8.0)" opacity="0.68" filter="url(#fAO)">
        <polygon points="{left_crown_pts}" fill="#010710"/>
        <polygon points="{right_crown_pts}" fill="#010710"/>
        <path d="{ribbon['shell']}" fill="#010710"/>
        <path d="{arch_path(45.5)}" fill="none" stroke="#010710" stroke-width="{f(10.5*k)}"/>
        <polygon points="{tri_pts}" fill="#010710"/>
      </g>

      <!-- Extruded 3D Sidewall Depth (anodized metallic thickness) -->
      <g transform="translate(2.6, 4.0)">
        <polygon points="{left_crown_pts}" fill="#063B74"/>
        <polygon points="{right_crown_pts}" fill="#4A6078"/>
        <path d="{ribbon['shell']}" fill="#061D3D"/>
        <path d="{arch_path(45.5)}" fill="none" stroke="#455B72" stroke-width="{f(9.6*k)}"/>
        <path d="{arch_path(32.0)}" fill="none" stroke="#455B72" stroke-width="{f(7.8*k)}"/>
        <polygon points="{tri_pts}" fill="#0B2244"/>
      </g>

      <!-- Illuminated Architectural Towers -->
      <polygon points="{left_crown_pts}" fill="url(#gLeftCrown)" stroke="#A2E1FF" stroke-width="{f(1.0*k)}" stroke-opacity="0.75"/>
      {''.join(bars_svg)}
      <polygon points="{right_crown_pts}" fill="url(#gChromeMetal)" stroke="#FFFFFF" stroke-width="{f(1.0*k)}" stroke-opacity="0.8"/>

      <!-- 3D Sculpted Sweeping S-Ribbon (Luminous Sapphire Shell + Cobalt Core + Specular Sky Ridge) -->
      <path d="{ribbon['shell']}" fill="url(#gRibbonSapphire)" stroke="url(#gRimSpec)" stroke-width="{f(2.4*k)}" stroke-linejoin="round"/>
      <path d="{ribbon['cobalt']}" fill="url(#gRibbonCobalt)"/>
      <path d="{ribbon['sky']}" fill="url(#gRibbonSky)"/>
      <path d="{ribbon['sky']}" fill="none" stroke="#FFFFFF" stroke-opacity="0.58" stroke-width="{f(1.2*k)}"/>

      <!-- Concentric 3D Brushed Chrome Arches + Illuminated Pearl-White Triangle Pinnacle -->
      <path d="{arch_path(45.5)}" fill="none" stroke="url(#gChromeMetal)" stroke-width="{f(9.2*k)}"/>
      <path d="{arch_path(32.0)}" fill="none" stroke="url(#gChromeMetal)" stroke-width="{f(7.4*k)}"/>
      <polygon points="{tri_pts}" fill="url(#gTowerWhite)"/>
    '''

    if style in ('full', 'squircle'):
        clip_start = '<g clip-path="url(#squircleClip)">' if style == 'squircle' else '<g>'
        border_shape = (
            '<rect x="10" y="10" width="1004" height="1004" rx="224" fill="none" stroke="url(#gOuterRim)" stroke-width="7"/>'
            if style == 'squircle' else
            '<rect x="0" y="0" width="1024" height="1024" fill="none" stroke="url(#gOuterRim)" stroke-width="6" opacity="0.45"/>'
        )
        bg_svg = f'''
  {clip_start}
    <rect x="0" y="0" width="1024" height="1024" fill="url(#gBgBase)"/>
    <ellipse cx="340" cy="220" rx="580" ry="460" fill="url(#gTopGlow)"/>
    <ellipse cx="780" cy="840" rx="480" ry="380" fill="url(#gBottomBounce)"/>
    <path d="M-80 280 Q512 420 1104 160 L1104 -40 L-80 -40 Z" fill="url(#gGlassSheen)" opacity="0.22"/>
    {border_shape}
    <g transform="translate({tx:.2f},{ty:.2f}) scale({sc:.4f})">
      {emblem_3d}
    </g>
  </g>
'''
    else:
        bg_svg = f'''
  <g transform="translate({tx:.2f},{ty:.2f}) scale({sc:.4f})">
    {emblem_3d}
  </g>
'''

    return f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024" width="1024" height="1024" fill="none">
  <defs>
    <clipPath id="squircleClip">
      <rect x="8" y="8" width="1008" height="1008" rx="226"/>
    </clipPath>
    <linearGradient id="gBgBase" x1="120" y1="40" x2="900" y2="980" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#133A6D"/>
      <stop offset="46%" stop-color="#092142"/>
      <stop offset="100%" stop-color="#041022"/>
    </linearGradient>
    <radialGradient id="gTopGlow" cx="0.5" cy="0.5" r="0.5">
      <stop offset="0%" stop-color="#54BCFF" stop-opacity="0.38"/>
      <stop offset="55%" stop-color="#1074CA" stop-opacity="0.12"/>
      <stop offset="100%" stop-color="#092142" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="gBottomBounce" cx="0.5" cy="0.5" r="0.5">
      <stop offset="0%" stop-color="#38A6F8" stop-opacity="0.24"/>
      <stop offset="100%" stop-color="#041022" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="gGlassSheen" x1="512" y1="0" x2="512" y2="380" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#FFFFFF" stop-opacity="0.58"/>
      <stop offset="100%" stop-color="#FFFFFF" stop-opacity="0"/>
    </linearGradient>
    <linearGradient id="gOuterRim" x1="0" y1="0" x2="1024" y2="1024" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#B0E4FF" stop-opacity="0.80"/>
      <stop offset="35%" stop-color="#5AC3FD" stop-opacity="0.32"/>
      <stop offset="100%" stop-color="#1E4E86" stop-opacity="0.50"/>
    </linearGradient>
    <linearGradient id="gLeftCrown" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#58C4FF"/>
      <stop offset="45%" stop-color="#1686E6"/>
      <stop offset="100%" stop-color="#0A54A2"/>
    </linearGradient>
    <linearGradient id="gTowerWhite" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#FFFFFF"/>
      <stop offset="65%" stop-color="#E2EEF9"/>
      <stop offset="100%" stop-color="#A6BCD2"/>
    </linearGradient>
    <linearGradient id="gCobaltMetal" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#7AD6FF"/>
      <stop offset="55%" stop-color="#2294F0"/>
      <stop offset="100%" stop-color="#0E5DA8"/>
    </linearGradient>
    <linearGradient id="gChromeMetal" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#FFFFFF"/>
      <stop offset="36%" stop-color="#D2E0EC"/>
      <stop offset="70%" stop-color="#9EB0C2"/>
      <stop offset="100%" stop-color="#708499"/>
    </linearGradient>
    <linearGradient id="gRibbonSapphire" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#2876C4"/>
      <stop offset="48%" stop-color="#144D8E"/>
      <stop offset="100%" stop-color="#0B2E5C"/>
    </linearGradient>
    <linearGradient id="gRibbonCobalt" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#48B5FF"/>
      <stop offset="48%" stop-color="#1886E6"/>
      <stop offset="100%" stop-color="#0B539E"/>
    </linearGradient>
    <linearGradient id="gRibbonSky" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#E5F7FF"/>
      <stop offset="35%" stop-color="#7CD6FF"/>
      <stop offset="75%" stop-color="#35ADFF"/>
      <stop offset="100%" stop-color="#1A86E4"/>
    </linearGradient>
    <linearGradient id="gRimSpec" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#FFFFFF" stop-opacity="0.95"/>
      <stop offset="50%" stop-color="#9BE0FF" stop-opacity="0.70"/>
      <stop offset="100%" stop-color="#3A89D4" stop-opacity="0.58"/>
    </linearGradient>
    <filter id="fAO" x="-20%" y="-20%" width="140%" height="140%">
      <feGaussianBlur stdDeviation="3.4"/>
    </filter>
  </defs>
  {bg_svg}
</svg>
'''


def generate_react_brand_component(ribbon: dict, meta_master: dict, meta_nav: dict, out_tsx_path: str):
    """
    Generate src/web/components/SwkBrand.tsx — pure inline GPU Skia SVG components
    (<SwkLogo /> and <SwkEmblem />) so the web header, footer, hero banner, and login page
    render with 100% razor-sharp native vector pixels (zero <img> bitmap mipmap blur on Windows Chrome!).
    """
    k = ribbon['px_scale']
    def cx(orig_x): return round((orig_x - 20.0) * k, 2)
    def cy(orig_y): return round((orig_y - 24.0) * k, 2)
    def f(v): return f'{v:.2f}'.rstrip('0').rstrip('.') if '.' in f'{v:.2f}' else f'{v:.2f}'

    left_crown = ' '.join(f'{f(cx(x))},{f(cy(y))}' for x, y in [
        (100, 26), (105, 26), (107, 64), (114, 72), (114, 102), (178, 170), (100, 170)
    ])
    right_crown = ' '.join(f'{f(cx(x))},{f(cy(y))}' for x, y in [
        (256.5, 127), (260.5, 127), (260.5, 255), (188, 255), (253.5, 178), (255.5, 156)
    ])

    def bars_to_json(bars):
        return json.dumps([[round(cx(bx), 2), round(cy(168), 2), round(bw * k, 2), round((by_end - 168) * k, 2)] for bx, bw, by_end in bars])

    def rbars_to_json(bars):
        return json.dumps([[round(cx(bx), 2), round(cy(254), 2), round(bw * k, 2), round((by_end - 254) * k, 2), kind] for bx, bw, by_end, kind in bars])

    l_master = bars_to_json([(100.0, 5.2, 444), (112.1, 5.2, 446), (124.2, 5.2, 434), (136.3, 5.2, 412), (148.4, 5.2, 398), (160.5, 5.2, 392), (172.6, 5.4, 390)])
    l_nav = bars_to_json([(100.0, 8.6, 444), (117.5, 8.6, 442), (135.0, 8.6, 414), (152.5, 8.6, 396), (170.0, 8.6, 390)])
    r_master = rbars_to_json([(188.5, 5.2, 392, 'c'), (200.0, 5.2, 398, 'c'), (211.5, 5.2, 408, 'c'), (223.0, 5.2, 424, 'c'), (234.5, 5.2, 442, 'c'), (245.5, 5.2, 446, 'p'), (255.5, 5.0, 434, 'p')])
    r_nav = rbars_to_json([(189.0, 8.6, 392, 'c'), (206.5, 8.6, 402, 'c'), (224.0, 8.6, 424, 'c'), (241.5, 8.6, 444, 'p'), (254.0, 6.6, 432, 'p')])

    acx, acy, base_y = cx(179.5), cy(468.0), cy(547.0)
    def arch_d(r_orig):
        r = r_orig * k
        return f'M{f(acx-r)} {f(base_y)} L{f(acx-r)} {f(acy)} A{f(r)} {f(r)} 0 0 1 {f(acx+r)} {f(acy)} L{f(acx+r)} {f(base_y)}'

    r_cap = 55.5 * k
    x_l = acx - r_cap * math.cos(math.radians(12))
    y_l = acy - r_cap * math.sin(math.radians(12))
    x_r = acx + r_cap * math.cos(math.radians(12))
    y_r = acy - r_cap * math.sin(math.radians(12))
    cap_d = f'M{f(x_l)} {f(y_l)} A{f(r_cap)} {f(r_cap)} 0 0 1 {f(x_r)} {f(y_r)}'
    tri_pts = f'{f(cx(179.5))},{f(cy(458))} {f(cx(202.5))},{f(cy(547))} {f(cx(156.5))},{f(cy(547))}'

    tsx = f'''/* Auto-generated by tools/brand/build-precision-brand.py — DO NOT HAND-EDIT PATHS. */
import React from 'react'

const RIBBON_SHELL = {json.dumps(ribbon['shell'])}
const RIBBON_COBALT = {json.dumps(ribbon['cobalt'])}
const RIBBON_SKY = {json.dumps(ribbon['sky'])}

const LEFT_CROWN = {json.dumps(left_crown)}
const RIGHT_CROWN = {json.dumps(right_crown)}
const LEFT_BARS_MASTER: readonly [number, number, number, number][] = {l_master}
const LEFT_BARS_NAV: readonly [number, number, number, number][] = {l_nav}
const RIGHT_BARS_MASTER: readonly [number, number, number, number, 'c' | 'p'][] = {r_master}
const RIGHT_BARS_NAV: readonly [number, number, number, number, 'c' | 'p'][] = {r_nav}

const ARCH_CAP = {json.dumps(cap_d)}
const ARCH_OUT = {json.dumps(arch_d(45.5))}
const ARCH_IN = {json.dumps(arch_d(32.0))}
const ARCH_TRI = {json.dumps(tri_pts)}

const MASTER_SWK = {json.dumps(meta_master['d_swk'])}
const MASTER_PROP = {json.dumps(meta_master['d_prop'])}
const NAV_SWK = {json.dumps(meta_nav['d_swk'])}
const NAV_PROP = {json.dumps(meta_nav['d_prop'])}

const K = {k:.6f}

function EmblemPaths({{ tone, detail }}: {{ tone: 'light' | 'dark'; detail: 'master' | 'nav' }}) {{
  const isDark = tone === 'dark'
  const cNavy = isDark ? '#134987' : '#0B2545'
  const cCobalt = isDark ? '#1C8EF0' : '#1074CA'
  const cSky = isDark ? '#70D1FF' : '#5AC3FD'
  const cPlat = isDark ? '#CBD8E6' : '#8896A3'
  const cLeftBar = isDark ? '#FFFFFF' : '#0B2545'
  const cRightBar = isDark ? '#5AC3FD' : '#1074CA'
  const cCap = isDark ? '#FFFFFF' : '#0B2545'

  const lBars = detail === 'nav' ? LEFT_BARS_NAV : LEFT_BARS_MASTER
  const rBars = detail === 'nav' ? RIGHT_BARS_NAV : RIGHT_BARS_MASTER
  const capSw = (detail === 'nav' ? 8.8 : 7.2) * K
  const outSw = (detail === 'nav' ? 9.6 : 8.2) * K
  const inSw = (detail === 'nav' ? 8.2 : 6.8) * K

  return (
    <>
      <polygon points={{LEFT_CROWN}} fill={{cCobalt}} />
      {{lBars.map(([x, y, w, h], i) => (
        <rect key={{`l-${{i}}`}} x={{x}} y={{y}} width={{w}} height={{h}} fill={{cLeftBar}} />
      ))}}
      <polygon points={{RIGHT_CROWN}} fill={{cPlat}} />
      {{rBars.map(([x, y, w, h, kind], i) => (
        <rect key={{`r-${{i}}`}} x={{x}} y={{y}} width={{w}} height={{h}} fill={{kind === 'c' ? cRightBar : cPlat}} />
      ))}}
      <path
        d={{RIBBON_SHELL}}
        fill={{cNavy}}
        stroke={{isDark ? '#B8E3FF' : undefined}}
        strokeWidth={{isDark ? 2.4 * K : undefined}}
        strokeLinejoin="round"
      />
      <path d={{RIBBON_COBALT}} fill={{cCobalt}} />
      <path d={{RIBBON_SKY}} fill={{cSky}} />
      <path d={{ARCH_CAP}} fill="none" stroke={{cCap}} strokeWidth={{capSw}} strokeLinecap="round" />
      <path d={{ARCH_OUT}} fill="none" stroke={{cPlat}} strokeWidth={{outSw}} />
      <path d={{ARCH_IN}} fill="none" stroke={{cPlat}} strokeWidth={{inSw}} />
      <polygon points={{ARCH_TRI}} fill={{cCap}} />
    </>
  )
}}

/**
 * Razor-sharp inline GPU Skia vector SWK Properties corporate logo.
 * Use variant="nav" for 44-56px headers & compact bars, and variant="master" for hero/footer lockups.
 */
export function SwkLogo({{
  tone = 'light',
  variant = 'master',
  className = '',
  style,
  label = 'SWK Properties',
}}: {{
  tone?: 'light' | 'dark'
  variant?: 'master' | 'nav'
  className?: string
  style?: React.CSSProperties
  label?: string
}}) {{
  const isNav = variant === 'nav'
  const vbW = isNav ? {meta_nav['vb_w']} : {meta_master['vb_w']}
  const vbH = isNav ? {meta_nav['vb_h']} : {meta_master['vb_h']}
  const emTransform = isNav ? {json.dumps(meta_nav['em_transform'])} : {json.dumps(meta_master['em_transform'])}
  const [divX, divY, divW, divH] = isNav
    ? {json.dumps(list(meta_nav['div']))}
    : {json.dumps(list(meta_master['div']))}
  const cSwk = tone === 'dark' ? '#FFFFFF' : '#0B2545'
  const cProp = tone === 'dark' ? '#5AC3FD' : '#1074CA'
  const cDiv = tone === 'dark' ? '#7B95B0' : '#8896A3'

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox={{`0 0 ${{vbW}} ${{vbH}}`}}
      fill="none"
      role="img"
      aria-label={{label}}
      className={{className}}
      style={{{{ display: 'block', flexShrink: 0, aspectRatio: `${{vbW}} / ${{vbH}}`, ...style }}}}
    >
      <g transform={{emTransform}}>
        <EmblemPaths tone={{tone}} detail={{isNav ? 'nav' : 'master'}} />
      </g>
      <rect x={{divX}} y={{divY}} width={{divW}} height={{divH}} rx="1.2" fill={{cDiv}} />
      <path d={{isNav ? NAV_SWK : MASTER_SWK}} fill={{cSwk}} />
      <path d={{isNav ? NAV_PROP : MASTER_PROP}} fill={{cProp}} />
    </svg>
  )
}}

/**
 * Razor-sharp inline GPU Skia vector SWK Emirates Towers + S-Ribbon emblem mark.
 */
export function SwkEmblem({{
  tone = 'light',
  detail = 'nav',
  className = '',
  style,
  label = 'SWK Properties',
}}: {{
  tone?: 'light' | 'dark'
  detail?: 'master' | 'nav'
  className?: string
  style?: React.CSSProperties
  label?: string
}}) {{
  const vb = 120
  const sc = (vb * 0.94) / {ribbon['h']:.2f}
  const tx = (vb - {ribbon['w']:.2f} * sc) / 2
  const ty = (vb - {ribbon['h']:.2f} * sc) / 2
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox={{`0 0 ${{vb}} ${{vb}}`}}
      fill="none"
      role="img"
      aria-label={{label}}
      className={{className}}
      style={{{{ display: 'block', flexShrink: 0, aspectRatio: '1 / 1', ...style }}}}
    >
      <g transform={{`translate(${{tx.toFixed(2)}},${{ty.toFixed(2)}}) scale(${{sc.toFixed(4)}})`}}>
        <EmblemPaths tone={{tone}} detail={{detail}} />
      </g>
    </svg>
  )
}}
'''
    with open(out_tsx_path, 'w', encoding='utf-8') as fh:
        fh.write(tsx)
    print(f'   -> Generated inline React component {out_tsx_path} ({len(tsx)/1024:.2f} KB)')


def main():
    out_dir = sys.argv[1] if len(sys.argv) > 1 else '/tmp/swk-precision-brand'
    react_tsx = sys.argv[2] if len(sys.argv) > 2 else ''
    os.makedirs(out_dir, exist_ok=True)

    print('1. Extracting smooth cubic-Bezier S-ribbon geometry from official master logo...')
    ribbon = extract_smooth_ribbon_paths(target_h=200.0)

    print('2. Building precision mathematical lockups, emblems, favicons & 3D studio SVGs...')
    files = {}
    files['swk-logo-light.svg'], meta_master = build_lockup_svg(ribbon, variant='master', tone='light')
    files['swk-logo-dark.svg'], _ = build_lockup_svg(ribbon, variant='master', tone='dark')
    files['swk-logo-nav-light.svg'], meta_nav = build_lockup_svg(ribbon, variant='nav', tone='light')
    files['swk-logo-nav-dark.svg'], _ = build_lockup_svg(ribbon, variant='nav', tone='dark')
    files['swk-logo-stacked-light.svg'] = build_stacked_svg(ribbon, tone='light')
    files['swk-logo-stacked-dark.svg'] = build_stacked_svg(ribbon, tone='dark')
    files['swk-icon-light.svg'] = build_square_emblem_svg(ribbon, mode='light', detail='master', vb_size=220, fill_ratio=0.92)
    files['swk-icon-dark.svg'] = build_square_emblem_svg(ribbon, mode='dark', detail='master', vb_size=220, fill_ratio=0.92)
    files['swk-icon-nav-light.svg'] = build_square_emblem_svg(ribbon, mode='light', detail='nav', vb_size=120, fill_ratio=0.94)
    files['swk-icon-nav-dark.svg'] = build_square_emblem_svg(ribbon, mode='dark', detail='nav', vb_size=120, fill_ratio=0.94)
    files['swk-icon-mono-navy.svg'] = build_square_emblem_svg(ribbon, mode='mono_navy', detail='master', vb_size=220, fill_ratio=0.92)
    files['swk-icon-mono-white.svg'] = build_square_emblem_svg(ribbon, mode='mono_white', detail='master', vb_size=220, fill_ratio=0.92)
    files['favicon.svg'] = build_favicon_svg(ribbon, adaptive=True)
    files['favicon-static.svg'] = build_favicon_svg(ribbon, adaptive=False)
    files['swk-app-icon-3d.svg'] = build_studio_3d_app_icon_svg(ribbon, style='full')
    files['swk-app-icon-3d-rounded.svg'] = build_studio_3d_app_icon_svg(ribbon, style='squircle')
    files['swk-emblem-3d-floating.svg'] = build_studio_3d_app_icon_svg(ribbon, style='floating')

    for name, content in files.items():
        with open(os.path.join(out_dir, name), 'w', encoding='utf-8') as fh:
            fh.write(content)
        print(f'   -> {name:<30s} {len(content)/1024:6.2f} KB')

    if react_tsx:
        generate_react_brand_component(ribbon, meta_master, meta_nav, react_tsx)

    print('3. Rendering 4x supersampled PNGs & visual QA sheets...')
    for svg_name, png_w in [
        ('swk-logo-light.svg', 1600),
        ('swk-logo-dark.svg', 1600),
        ('swk-logo-nav-light.svg', 1600),
        ('swk-logo-nav-dark.svg', 1600),
        ('swk-app-icon-3d.svg', 2048),
        ('swk-app-icon-3d-rounded.svg', 2048),
        ('swk-emblem-3d-floating.svg', 2048),
    ]:
        subprocess.run([
            'rsvg-convert', '-w', str(png_w),
            '-o', os.path.join(out_dir, svg_name.replace('.svg', '.png')),
            os.path.join(out_dir, svg_name),
        ], check=True)

    # Render crisp transparent favicons (with subtle alpha-preserving sharpness boost at 16 & 32px!)
    fav_512 = os.path.join(out_dir, 'favicon-512.png')
    subprocess.run(['rsvg-convert', '-w', '512', '-h', '512', '-o', fav_512, os.path.join(out_dir, 'favicon-static.svg')], check=True)
    im_fav_src = Image.open(fav_512).convert('RGBA')
    for sz in (16, 32, 48, 64):
        tmp_4x = os.path.join(out_dir, f'_fav_{sz*4}.png')
        subprocess.run(['rsvg-convert', '-w', str(sz * 4), '-h', str(sz * 4), '-o', tmp_4x, os.path.join(out_dir, 'favicon-static.svg')], check=True)
        im_sz = Image.open(tmp_4x).convert('RGBA').resize((sz, sz), Image.Resampling.LANCZOS)
        if sz <= 32:
            # Subtle alpha contrast boost so 16px edges stay bold & crisp without haloing
            r, g, b, a = im_sz.split()
            a = a.point(lambda v: min(255, int(v * 1.18)) if v > 28 else 0)
            im_sz = Image.merge('RGBA', (r, g, b, a))
        im_sz.save(os.path.join(out_dir, f'favicon-{sz}.png'))
        os.remove(tmp_4x)

    # QA Sheet 1: Master + Nav lockups (Light & Dark)
    qa1 = Image.new('RGB', (1600, 1080), (244, 247, 251))
    card_w, card_h = 740, 480
    def paste_card(canvas, bg, img_path, x, y, max_w, max_h):
        card = Image.new('RGB', (card_w, card_h), bg)
        im = Image.open(img_path).convert('RGBA')
        im.thumbnail((max_w, max_h), Image.Resampling.LANCZOS)
        card.paste(im, ((card_w - im.width) // 2, (card_h - im.height) // 2), im)
        canvas.paste(card, (x, y))

    paste_card(qa1, (255, 255, 255), os.path.join(out_dir, 'swk-logo-light.png'), 40, 40, 620, 340)
    paste_card(qa1, (8, 27, 54), os.path.join(out_dir, 'swk-logo-dark.png'), 820, 40, 620, 340)
    paste_card(qa1, (255, 255, 255), os.path.join(out_dir, 'swk-logo-nav-light.png'), 40, 560, 620, 340)
    paste_card(qa1, (8, 27, 54), os.path.join(out_dir, 'swk-logo-nav-dark.png'), 820, 560, 620, 340)
    qa1.save(os.path.join(out_dir, 'qa-lockups-v2.png'))

    # QA Sheet 2: 3D App Icons + Favicons
    qa2 = Image.new('RGB', (1600, 960), (245, 248, 252))
    ic_full = Image.open(os.path.join(out_dir, 'swk-app-icon-3d.png')).convert('RGBA')
    ic_sq = Image.open(os.path.join(out_dir, 'swk-app-icon-3d-rounded.png')).convert('RGBA')
    ic_fl = Image.open(os.path.join(out_dir, 'swk-emblem-3d-floating.png')).convert('RGBA')

    qa2.paste(ic_full.resize((360, 360), Image.Resampling.LANCZOS), (60, 50))
    qa2.paste(ic_sq.resize((360, 360), Image.Resampling.LANCZOS), (470, 50), ic_sq.resize((360, 360), Image.Resampling.LANCZOS))
    dark_sq = Image.new('RGB', (360, 360), (11, 37, 69))
    dark_sq.paste(ic_fl.resize((360, 360), Image.Resampling.LANCZOS), (0, 0), ic_fl.resize((360, 360), Image.Resampling.LANCZOS))
    qa2.paste(dark_sq, (880, 50))
    qa2.paste(ic_sq.resize((128, 128), Image.Resampling.LANCZOS), (1300, 60), ic_sq.resize((128, 128), Image.Resampling.LANCZOS))
    qa2.paste(ic_sq.resize((64, 64), Image.Resampling.LANCZOS), (1300, 215), ic_sq.resize((64, 64), Image.Resampling.LANCZOS))
    qa2.paste(ic_sq.resize((48, 48), Image.Resampling.LANCZOS), (1385, 231), ic_sq.resize((48, 48), Image.Resampling.LANCZOS))

    fav16 = Image.open(os.path.join(out_dir, 'favicon-16.png')).convert('RGBA')
    fav32 = Image.open(os.path.join(out_dir, 'favicon-32.png')).convert('RGBA')
    fav64 = Image.open(os.path.join(out_dir, 'favicon-64.png')).convert('RGBA')

    fav_dark_svg = build_favicon_svg(ribbon, adaptive=False).replace('#041328', '#FFFFFF').replace('#0A5EC2', '#2196F3').replace('#30B2FF', '#7CD8FF').replace('#4B6075', '#D0DEEC')
    with open(os.path.join(out_dir, '_fav_dark.svg'), 'w') as fh:
        fh.write(fav_dark_svg)
    subprocess.run(['rsvg-convert', '-w', '128', '-h', '128', '-o', os.path.join(out_dir, '_fav_dark_128.png'), os.path.join(out_dir, '_fav_dark.svg')], check=True)
    fav_d128 = Image.open(os.path.join(out_dir, '_fav_dark_128.png')).convert('RGBA')
    fav_d16 = fav_d128.resize((16, 16), Image.Resampling.LANCZOS)
    fav_d32 = fav_d128.resize((32, 32), Image.Resampling.LANCZOS)
    fav_d64 = fav_d128.resize((64, 64), Image.Resampling.LANCZOS)

    for bg, f16, f32, f64, ox in [
        ((255, 255, 255), fav16, fav32, fav64, 60),
        ((222, 225, 230), fav16, fav32, fav64, 570),
        ((32, 33, 36), fav_d16, fav_d32, fav_d64, 1080),
    ]:
        box = Image.new('RGB', (460, 440), bg)
        box.paste(f16, (40, 40), f16)
        box.paste(f32, (90, 32), f32)
        box.paste(f64, (160, 16), f64)
        box.paste(f16.resize((128, 128), Image.Resampling.NEAREST), (40, 130), f16.resize((128, 128), Image.Resampling.NEAREST))
        box.paste(f32.resize((128, 128), Image.Resampling.NEAREST), (200, 130), f32.resize((128, 128), Image.Resampling.NEAREST))
        h128 = fav_d128 if bg == (32, 33, 36) else im_fav_src.resize((128, 128), Image.Resampling.LANCZOS)
        box.paste(h128, (160, 290), h128)
        qa2.paste(box, (ox, 470))

    qa2.save(os.path.join(out_dir, 'qa-3d-and-favicons-v2.png'))
    print('DONE! v2 QA sheets saved to', out_dir)


if __name__ == '__main__':
    main()
