#!/usr/bin/env python3
"""
Install the official SWK Properties brand kit (SWK_Properties_Complete_Brand_Kit.zip) into SWK OS.

  unzip SWK_Properties_Complete_Brand_Kit.zip -d /tmp/kit
  python3 tools/brand/install-brand-kit.py /tmp/kit      # web images, letterhead art, Android + iOS images
  python3 tools/brand/recolor-palette.py                  # then move the code onto the kit's colours

Every existing brand image keeps its path, pixel size and the box its artwork filled, so nothing in the
layout moves; only the artwork changes. What each file becomes is decided from what it was:
  - navy squares (favicons, app icons)      -> the emblem on Deep Abyssal Midnight (#071324)
  - transparent, light artwork               -> the kit's "dark" variant (made for dark surfaces)
  - transparent, dark artwork                -> the kit's "light" variant (made for light surfaces)
  - white / black one-colour versions        -> tonal white / ink versions of the logo
  - very faint images (watermarks)           -> the emblem at the same faintness
Wide images get the horizontal logo, "stacked" files the stacked logo, square ones the emblem.
SVG logos become SVGs that carry the artwork as an embedded PNG (the logo is not a flat vector drawing).
"""
import base64, io, os, sys
from PIL import Image, ImageOps, ImageDraw, ImageFilter

KIT = sys.argv[1] if len(sys.argv) > 1 else None
if not KIT or not os.path.isdir(KIT):
    sys.exit(__doc__)
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
PUB = os.path.join(ROOT, 'public')

NAVY = (7, 19, 36)          # Deep Abyssal Midnight #071324
INK = (10, 25, 47)          # Deep Navy Ink #0A192F


def load(rel):
    return Image.open(os.path.join(KIT, rel)).convert('RGBA')


def trim(im):
    a = im.getchannel('A').point(lambda v: 255 if v > 8 else 0)
    return im.crop(a.getbbox())


SRC = {
    'emblem_light': trim(load('02_Icons/swk_icon_light_transparent.png')),
    'emblem_dark': trim(load('02_Icons/swk_icon_dark_transparent.png')),
    'h_light': trim(load('01_Logos/swk_logo_horizontal_light_transparent.png')),
    'h_dark': trim(load('01_Logos/swk_logo_horizontal_dark_transparent.png')),
    's_light': trim(load('01_Logos/swk_logo_stacked_light_transparent.png')),
    's_dark': trim(load('01_Logos/swk_logo_stacked_dark_transparent.png')),
}
NAVY_ICON = Image.open(os.path.join(KIT, '03_Favicons/android-chrome-512x512.png')).convert('RGBA')


def tonal(im, colour, keep=0.25):
    """One-colour version that keeps a little of the logo's shading."""
    g = ImageOps.grayscale(im)
    lo, hi = g.getextrema()
    base = Image.new('RGBA', im.size, colour + (255,))
    shade = g.point(lambda v: int(255 * (v - lo) / max(1, hi - lo)))
    if colour == (255, 255, 255):
        rgb = Image.merge('RGB', [shade.point(lambda v: int(255 - (255 - v) * keep))] * 3)
    else:
        rgb = Image.merge('RGB', [Image.new('L', im.size, c) for c in colour])
        rgb = Image.blend(rgb, Image.merge('RGB', [shade] * 3), keep * 0.6)
    out = rgb.convert('RGBA'); out.putalpha(im.getchannel('A'))
    return out


def fit(art, size, box=None, pad=0.0):
    W, H = size
    bx0, by0, bx1, by1 = box or (0, 0, W, H)
    bw, bh = (bx1 - bx0) * (1 - pad), (by1 - by0) * (1 - pad)
    s = min(bw / art.width, bh / art.height)
    a = art.resize((max(1, round(art.width * s)), max(1, round(art.height * s))), Image.LANCZOS)
    canvas = Image.new('RGBA', size, (0, 0, 0, 0))
    canvas.alpha_composite(a, (round(bx0 + ((bx1 - bx0) - a.width) / 2), round(by0 + ((by1 - by0) - a.height) / 2)))
    return canvas


def navy_square(size, rounded=False):
    W, H = size
    im = NAVY_ICON.resize(size, Image.LANCZOS)
    if rounded:
        m = Image.new('L', size, 0)
        ImageDraw.Draw(m).rounded_rectangle((0, 0, W - 1, H - 1), radius=round(W * 0.22), fill=255)
        im.putalpha(m)
    return im


def save(im, path):
    ext = path.rsplit('.', 1)[-1].lower()
    if ext == 'webp':
        im.save(path, 'WEBP', quality=92, method=6)
    elif ext in ('jpg', 'jpeg'):
        bg = Image.new('RGB', im.size, NAVY); bg.paste(im, mask=im.getchannel('A')); bg.save(path, 'JPEG', quality=90)
    elif ext == 'ico':
        im.save(path, sizes=[(16, 16), (32, 32), (48, 48), (64, 64)])
    else:
        im.save(path, 'PNG', optimize=True)


def kind(name, w, h):
    n = name.lower()
    if 'stacked' in n:
        return 's'
    if w / h > 1.8:
        return 'h'
    return 'emblem'


def describe(im):
    a = im.getchannel('A')
    bbox = a.point(lambda v: 255 if v > 24 else 0).getbbox()
    corner = im.getpixel((0, 0))
    small = im.resize((64, max(1, round(64 * im.height / im.width))))
    px = [p for p in small.get_flattened_data() if p[3] > 200] if hasattr(small, 'get_flattened_data') else [p for p in small.getdata() if p[3] > 200]
    lum = sum(0.3 * p[0] + 0.59 * p[1] + 0.11 * p[2] for p in px) / max(1, len(px))
    return bbox, corner, lum, a.getextrema()[1]


LETTERHEAD_DIR = os.path.join('brand', 'letterhead') + os.sep
SKIP = ('brand/web/uae-skyline-flagship.webp',)


def regenerate(rel):
    path = os.path.join(PUB, rel)
    old = Image.open(path)
    old = old.convert('RGBA')
    W, H = old.size
    bbox, corner, lum, amax = describe(old)
    name = os.path.basename(rel)
    k = kind(name, W, H)
    if rel.startswith('og') or name.startswith('og'):
        im = Image.new('RGBA', (W, H), NAVY + (255,))
        im.alpha_composite(fit(SRC['h_dark'], (W, H), (W * .12, H * .22, W * .88, H * .78)))
        return im, 'navy banner + horizontal logo'
    if corner[3] == 255 and bbox == (0, 0, W, H):
        return navy_square((W, H)), 'navy square icon'
    if 'rounded' in name and bbox == (0, 0, W, H):
        return navy_square((W, H), rounded=True), 'navy rounded icon'
    if bbox is None:   # faint watermark
        art = fit(SRC['emblem_light'], (W, H), (0, 0, W, H), pad=0.04)
        a = art.getchannel('A').point(lambda v: round(v * amax / 255))
        art.putalpha(a)
        return art, f'watermark (max alpha {amax})'
    variant = 'dark' if lum > 120 else 'light'
    key = {'emblem': 'emblem_', 'h': 'h_', 's': 's_'}[k] + variant
    art = SRC[key]
    note = key
    if lum > 240:
        art, note = tonal(SRC[{'emblem': 'emblem_dark', 'h': 'h_dark', 's': 's_dark'}[k]], (255, 255, 255)), 'white one-colour'
    elif lum < 25:
        art, note = tonal(SRC[{'emblem': 'emblem_light', 'h': 'h_light', 's': 's_light'}[k]], INK), 'ink one-colour'
    if k in ('s', 'emblem'):   # the old artwork was tall and narrow: keep its vertical margins, use the full width
        bbox = (min(bbox[0], round(W * 0.06)), bbox[1], max(bbox[2], round(W * 0.94)), bbox[3])
    return fit(art, (W, H), bbox), note


def svg_wrap(art, vw, vh, max_px, fill=0.92):
    s = min(1.0, max_px / max(art.width, art.height))
    a = art.resize((round(art.width * s), round(art.height * s)), Image.LANCZOS)
    buf = io.BytesIO(); a.save(buf, 'PNG', optimize=True)
    b64 = base64.b64encode(buf.getvalue()).decode()
    # place the artwork centred in the original viewBox, keeping its aspect ratio
    sc = min(vw / a.width, vh / a.height) * fill
    w, h = a.width * sc, a.height * sc
    return (f'<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 {vw} {vh}" width="{vw}" height="{vh}">'
            f'<title>SWK Properties</title><image x="{(vw - w) / 2:.1f}" y="{(vh - h) / 2:.1f}" width="{w:.1f}" height="{h:.1f}" '
            f'preserveAspectRatio="xMidYMid meet" href="data:image/png;base64,{b64}" xlink:href="data:image/png;base64,{b64}"/></svg>\n')


def main():
    done = []
    for dirpath, _, files in os.walk(PUB):
        for f in files:
            rel = os.path.relpath(os.path.join(dirpath, f), PUB).replace(os.sep, '/')
            if not (rel.startswith(('brand/', 'favicon')) or f.startswith(('icon-', 'app-icon', 'apple-touch', 'og.', 'swk-logo'))):
                continue
            if rel.startswith(('brand/apps/', 'brand/letterhead/')) or rel in SKIP or 'skyline' in f:
                continue
            ext = f.rsplit('.', 1)[-1].lower()
            path = os.path.join(PUB, rel)
            if ext in ('png', 'webp', 'jpg', 'jpeg'):
                im, note = regenerate(rel)
                save(im, path); done.append((rel, note))
            elif ext == 'ico':
                save(navy_square((64, 64)), path); done.append((rel, 'navy icon .ico'))
            elif ext == 'svg':
                raw = open(path, encoding='utf8').read()
                import re
                m = re.search(r'viewBox="0 0 ([\d.]+) ([\d.]+)"', raw)
                vw, vh = (float(m.group(1)), float(m.group(2))) if m else (260, 260)
                n = f.lower()
                if n.startswith('favicon'):
                    sq = navy_square((256, 256))
                    out = svg_wrap(sq, vw, vh, 256, fill=1.0)
                    done.append((rel, 'navy icon svg'))
                else:
                    k = 's' if 'stacked' in n else 'h' if vw / vh > 1.8 else 'emblem'
                    up = raw.upper()
                    dark = ('dark' in n and 'charcoal' not in n) or ('#FFFFFF' in up and '#101823' not in up)
                    art = SRC[{'emblem': 'emblem_', 'h': 'h_', 's': 's_'}[k] + ('dark' if dark else 'light')]
                    out = svg_wrap(art, vw, vh, 640 if k == 'emblem' else 1200)
                    done.append((rel, f'svg {k} {"dark" if dark else "light"}'))
                open(path, 'w', encoding='utf8').write(out)
    # favicons the kit supplies ready-made are used exactly as supplied
    import shutil
    KIT_FAV = {'favicon.ico': 'favicon.ico', 'favicon.svg': 'favicon.svg', 'favicon-16.png': 'favicon-16x16.png', 'favicon-32.png': 'favicon-32x32.png',
               'apple-touch-icon.png': 'apple-touch-icon.png', 'favicon-180.png': 'apple-touch-icon.png', 'favicon-192.png': 'android-chrome-192x192.png',
               'icon-192.png': 'android-chrome-192x192.png', 'favicon-512.png': 'android-chrome-512x512.png', 'icon-512.png': 'android-chrome-512x512.png'}
    for d in ('', 'favicon/'):
        for target, src in KIT_FAV.items():
            if os.path.exists(os.path.join(PUB, d + target)):
                shutil.copyfile(os.path.join(KIT, '03_Favicons', src), os.path.join(PUB, d + target))
                done = [(r, n) for r, n in done if r != d + target] + [(d + target, f'kit {src}')]
    for rel, note in sorted(done):
        print(f'{rel:62s} {note}')
    print(f'{len(done)} brand files regenerated')




# ---------------------------------------------------------------- letterhead art (public/brand/letterhead)
def _lerp_recolour(path, pairs):
    """Two-colour art: every pixel is a mix of two old colours; replace them with the two new ones."""
    im = Image.open(path).convert('RGBA')
    (o1, n1), (o2, n2) = pairs
    d = [o2[i] - o1[i] for i in range(3)]; dd = sum(x * x for x in d) or 1
    px = im.load()
    for y in range(im.height):
        for x in range(im.width):
            r, g, b, a = px[x, y]
            if a == 0:
                continue
            t = max(0.0, min(1.0, sum((c - o1[i]) * d[i] for i, c in enumerate((r, g, b))) / dd))
            px[x, y] = tuple(round(n1[i] + (n2[i] - n1[i]) * t) for i in range(3)) + (a,)
    im.save(path, 'PNG', optimize=True)


def letterhead():
    LH = os.path.join(PUB, 'brand', 'letterhead')
    hx = lambda h: tuple(int(h[i:i + 2], 16) for i in (1, 3, 5))
    old_navy, old_blue, old_grey = hx('#101823'), hx('#235576'), hx('#d6dee6')
    new_navy, new_blue, new_grey = hx('#0A192F'), hx('#2C74B3'), hx('#D5E3EE')
    for f in ('top-bar.png', 'bottom-bar.png'):
        _lerp_recolour(os.path.join(LH, f), [(old_navy, new_navy), (old_blue, new_blue)])
    for f in ('header-divider.png', 'footer-divider.png'):
        _lerp_recolour(os.path.join(LH, f), [(old_grey, new_grey), (old_blue, new_blue)])
    logo = os.path.join(LH, 'logo-cropped.png')
    W, H = Image.open(logo).size
    save(fit(SRC['h_light'], (W, H)), logo)
    wm = os.path.join(LH, 'watermark.png')
    old = Image.open(wm).convert('RGBA'); amax = old.getchannel('A').getextrema()[1]
    art = fit(SRC['emblem_light'], old.size, pad=0.04)
    art.putalpha(art.getchannel('A').point(lambda v: round(v * amax / 255)))
    save(art, wm)
    print('letterhead art: bars and dividers recoloured, logo and watermark replaced')


# ---------------------------------------------------------------- Android and iOS app images (mobile/)
def silhouette(im, colour=(255, 255, 255)):
    a = im.getchannel('A').point(lambda v: 255 if v > 96 else round(v * 255 / 96))
    out = Image.new('RGBA', im.size, colour + (0,)); out.putalpha(a)
    return out


def mobile():
    A = os.path.join(ROOT, 'mobile', 'android', 'app', 'src', 'main', 'res')
    I = os.path.join(ROOT, 'mobile', 'ios', 'App', 'App', 'Assets.xcassets')
    emblem = SRC['emblem_dark']
    count = 0
    for d in sorted(os.listdir(A)):
        dd = os.path.join(A, d)
        for f in sorted(os.listdir(dd)) if os.path.isdir(dd) else []:
            p = os.path.join(dd, f)
            if not f.endswith('.png'):
                continue
            W, H = Image.open(p).size
            if f == 'ic_launcher.png':
                im = navy_square((W, H))
            elif f == 'ic_launcher_round.png':
                im = navy_square((W, H)); m = Image.new('L', (W, H), 0)
                ImageDraw.Draw(m).ellipse((0, 0, W - 1, H - 1), fill=255); im.putalpha(m)
            elif f == 'ic_launcher_foreground.png':      # adaptive icon: keep inside the 66/108 safe zone
                im = fit(emblem, (W, H), (W * .2, H * .2, W * .8, H * .8))
            elif f == 'ic_launcher_monochrome.png':
                im = fit(silhouette(emblem), (W, H), (W * .22, H * .22, W * .78, H * .78))
            elif f == 'ic_stat_swk.png':                   # notification icon: white on transparent
                im = fit(silhouette(emblem), (W, H), (W * .1, H * .1, W * .9, H * .9))
            elif f == 'swk_splash_icon.png':               # Android 12 splash: inside the 2/3 circle
                im = fit(emblem, (W, H), (W * .22, H * .22, W * .78, H * .78))
            elif f == 'splash.png':
                im = Image.new('RGBA', (W, H), NAVY + (255,))
                im.alpha_composite(fit(SRC['s_dark'], (W, H), (W * .3, H * .3, W * .7, H * .7)))
                im = im.convert('RGB')
            else:
                continue
            im.save(p, 'PNG', optimize=True); count += 1
    icon = os.path.join(I, 'AppIcon.appiconset', 'AppIcon-512@2x.png')
    navy_square(Image.open(icon).size).convert('RGB').save(icon, 'PNG', optimize=True); count += 1
    for f in os.listdir(os.path.join(I, 'Splash.imageset')):
        if f.endswith('.png'):
            p = os.path.join(I, 'Splash.imageset', f)
            fit(emblem, Image.open(p).size).save(p, 'PNG', optimize=True); count += 1
    print(f'mobile: {count} Android / iOS images regenerated')


if __name__ == '__main__':
    main()
    letterhead()
    mobile()
