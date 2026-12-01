#!/usr/bin/env python3
"""
Regenerate the Android and iOS app icons and splash screens from the 2026 brand (public/brand/swk2).
Run from the repository root after tools/brand/install-brand-v2.py:  python3 tools/brand/mobile-icons-v2.py
Keeps every existing file name and pixel size, so no native project settings change.
"""
import glob, os
from PIL import Image, ImageDraw

NAVY = (16, 24, 35, 255)
B = 'public/brand/swk2'
ICON_DARK = Image.open(f'{B}/icon-dark.png').convert('RGBA')     # white + steel emblem, for navy
ICON_WHITE = Image.open(f'{B}/icon-white.png').convert('RGBA')   # all-white emblem (monochrome / notifications)
STACKED_DARK = Image.open(f'{B}/stacked-dark.png').convert('RGBA')

def trim(im):
    box = im.getbbox(); return im.crop(box) if box else im

EMBLEM, EMBLEM_W, STACKED = trim(ICON_DARK), trim(ICON_WHITE), trim(STACKED_DARK)

def place(art, size, frac, bg=None, circle=False):
    """art centred on a size×size canvas, scaled to frac of the canvas (by its longer side)."""
    w, h = size if isinstance(size, tuple) else (size, size)
    canvas = Image.new('RGBA', (w, h), bg or (0, 0, 0, 0))
    scale = frac * min(w, h) / max(art.width, art.height)
    a = art.resize((max(1, round(art.width * scale)), max(1, round(art.height * scale))), Image.LANCZOS)
    canvas.alpha_composite(a, ((w - a.width) // 2, (h - a.height) // 2))
    if circle:
        mask = Image.new('L', (w, h), 0); ImageDraw.Draw(mask).ellipse((0, 0, w - 1, h - 1), fill=255)
        out = Image.new('RGBA', (w, h), (0, 0, 0, 0)); out.paste(canvas, (0, 0), mask); return out
    return canvas

def each(pattern):
    for f in sorted(glob.glob(pattern)):
        yield f, Image.open(f).size

R = 'mobile/android/app/src/main/res'
for f, (w, h) in each(f'{R}/mipmap-*/ic_launcher.png'): place(EMBLEM, w, 0.62, NAVY).save(f)
for f, (w, h) in each(f'{R}/mipmap-*/ic_launcher_round.png'): place(EMBLEM, w, 0.58, NAVY, circle=True).save(f)
# adaptive icon: 108dp canvas, keep the art inside the 66dp safe zone
for f, (w, h) in each(f'{R}/mipmap-*/ic_launcher_foreground.png'): place(EMBLEM, w, 0.5).save(f)
for f, (w, h) in each(f'{R}/drawable-*/ic_launcher_monochrome.png'): place(EMBLEM_W, w, 0.5).save(f)
for f, (w, h) in each(f'{R}/drawable-*/ic_stat_swk.png'): place(EMBLEM_W, w, 0.86).save(f)
# Android 12+ splash icon: the system masks it to a circle of 2/3 of the canvas
for f, (w, h) in each(f'{R}/drawable-*/swk_splash_icon.png'): place(EMBLEM, w, 0.5).save(f)
# legacy splash screens (RGB): stacked lockup on navy
for f, (w, h) in each(f'{R}/drawable*/splash.png'): place(STACKED, (w, h), 0.42, NAVY).convert('RGB').save(f)

I = 'mobile/ios/App/App/Assets.xcassets'
for f, (w, h) in each(f'{I}/AppIcon.appiconset/*.png'): place(EMBLEM, w, 0.62, NAVY).convert('RGB').save(f)  # App Store: no alpha
for f, (w, h) in each(f'{I}/Splash.imageset/*.png'): place(EMBLEM, (w, h), 1.0).save(f)
print('mobile icons and splash screens regenerated')
