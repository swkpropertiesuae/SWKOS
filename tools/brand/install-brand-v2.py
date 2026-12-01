#!/usr/bin/env python3
"""
Install the SWK Properties brand kit (navy / brand blue, 2026) into public/.

Usage:
  python3 tools/brand/install-brand-v2.py <unzipped SWK_Properties_Brand_Assets dir> <unzipped letterhead .docx dir>

Writes public/brand/swk2/* (logos, icon, letterhead artwork), every favicon / app icon size, the social
share image, and overwrites the older brand file names that the code still references, so every screen,
print and PDF switches to the new artwork. Bump BRAND_VERSION in src/web/lib/brand.ts afterwards.
"""
import io, os, re, shutil, sys
from PIL import Image

kit, docx = sys.argv[1], sys.argv[2]
ROOT = os.path.join(os.path.dirname(__file__), '..', '..', 'public')
OUT = os.path.join(ROOT, 'brand', 'swk2')
os.makedirs(os.path.join(OUT, 'letterhead'), exist_ok=True)

def k(*p): return os.path.join(kit, *p)
def png(src, dst, width=None, bg=None):
    im = Image.open(src).convert('RGBA')
    if width and im.width > width:
        im = im.resize((width, round(im.height * width / im.width)), Image.LANCZOS)
    if bg:
        base = Image.new('RGBA', im.size, bg); base.alpha_composite(im); im = base
    os.makedirs(os.path.dirname(dst), exist_ok=True)
    ext = os.path.splitext(dst)[1].lower()
    if ext == '.webp': im.save(dst, 'WEBP', quality=92, method=6)
    elif ext in ('.jpg', '.jpeg'): im.convert('RGB').save(dst, 'JPEG', quality=90, optimize=True)
    else: im.save(dst, 'PNG', optimize=True)
def copy(src, dst):
    os.makedirs(os.path.dirname(dst), exist_ok=True); shutil.copyfile(src, dst)

T = '02_PNG_Transparent'
# ---------------------------------------------------------------- new brand set
png(k(T, 'SWK_Logo_Horizontal_LightBG_Primary_4K.png'), os.path.join(OUT, 'logo-light.png'), 2000)
png(k(T, 'SWK_Logo_Horizontal_DarkBG_Primary_4K.png'), os.path.join(OUT, 'logo-dark.png'), 2000)
png(k(T, 'SWK_Logo_Horizontal_AllWhite_4K.png'), os.path.join(OUT, 'logo-white.png'), 2000)
png(k(T, 'SWK_Logo_Horizontal_AllBlack_4K.png'), os.path.join(OUT, 'logo-black.png'), 2000)
copy(k('04_Web_and_Favicons', 'SWK_Logo_Header_LightBG.webp'), os.path.join(OUT, 'logo-light.webp'))
copy(k('04_Web_and_Favicons', 'SWK_Logo_Header_DarkBG.webp'), os.path.join(OUT, 'logo-dark.webp'))
png(k(T, 'SWK_Logo_Stacked_LightBG_Primary_2400px.png'), os.path.join(OUT, 'stacked-light.png'), 1200)
png(k(T, 'SWK_Logo_Stacked_DarkBG_Primary_2400px.png'), os.path.join(OUT, 'stacked-dark.png'), 1200)
png(k(T, 'SWK_Icon_LightBG_Primary_2048px.png'), os.path.join(OUT, 'icon-light.png'), 1024)
png(k(T, 'SWK_Icon_DarkBG_Primary_2048px.png'), os.path.join(OUT, 'icon-dark.png'), 1024)
png(k(T, 'SWK_Icon_AllWhite_2048px.png'), os.path.join(OUT, 'icon-white.png'), 1024)
png(k(T, 'SWK_Icon_LightBG_Primary_2048px.png'), os.path.join(OUT, 'icon-light-192.webp'), 192)
for n in ('LightBG_Primary', 'DarkBG_Primary', 'AllWhite', 'AllBlack'):
    copy(k('01_SVG_Vectors', f'SWK_Icon_{n}.svg'), os.path.join(OUT, f'icon-{n.lower().replace("_primary", "").replace("bg", "")}.svg'))
copy(k('04_Web_and_Favicons', 'SWK_OG_Share_Banner_1200x630.jpg'), os.path.join(OUT, 'og-share.jpg'))
copy(k('05_Social_Media_Kit', 'Email_Signature_LightBG_360x108.png'), os.path.join(OUT, 'email-signature-light.png'))
copy(k('05_Social_Media_Kit', 'Email_Signature_DarkBG_360x108.png'), os.path.join(OUT, 'email-signature-dark.png'))
copy(k('06_Brand_Specs', 'SWK_Brand_Color_Palette_and_Usage.txt'), os.path.join(OUT, 'BRAND-SPECS.txt'))

# ---------------------------------------------------------------- letterhead artwork (from the official .docx)
M = os.path.join(docx, 'word', 'media')
for src, name in (('image1.png', 'top-band.png'), ('image5.png', 'bottom-band.png'), ('image4.png', 'header-rule.png'),
                  ('image6.png', 'footer-rule.png'), ('image2.png', 'watermark.png'), ('image3.png', 'logo.png')):
    copy(os.path.join(M, src), os.path.join(OUT, 'letterhead', name))

# ---------------------------------------------------------------- favicons & app icons (navy tile)
fav = Image.open(k('04_Web_and_Favicons', 'android-chrome-512x512.png')).convert('RGBA')
def fav_at(size): return fav if size == 512 else fav.resize((size, size), Image.LANCZOS)
for size in (16, 32, 48, 64, 96, 128, 180, 192, 256, 512):
    im = fav_at(size)
    for d in (os.path.join(ROOT, 'favicon', f'favicon-{size}.png'), os.path.join(ROOT, f'favicon-{size}.png')):
        im.save(d, 'PNG', optimize=True)
fav_at(180).save(os.path.join(ROOT, 'favicon', 'apple-touch-icon.png'))
fav_at(180).save(os.path.join(ROOT, 'apple-touch-icon.png'))
for d in ('icon-192.png',): fav_at(192).save(os.path.join(ROOT, d))
for d in ('icon-512.png', 'app-icon-512.png'): fav.save(os.path.join(ROOT, d))
fav.save(os.path.join(ROOT, 'favicon.ico'), sizes=[(16, 16), (32, 32), (48, 48), (64, 64)])
shutil.copyfile(os.path.join(ROOT, 'favicon.ico'), os.path.join(ROOT, 'favicon', 'favicon.ico'))
# vector favicon: navy rounded tile + the dark-background emblem
icon_svg = open(k('01_SVG_Vectors', 'SWK_Icon_DarkBG_Primary.svg')).read()
inner = re.sub(r'^.*?<svg[^>]*>|</svg>\s*$', '', icon_svg, flags=re.S)
inner = re.sub(r'<title>.*?</title>', '', inner, flags=re.S)
svg = f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 260 260"><rect width="260" height="260" rx="44" fill="#101823"/><g transform="translate(26 26) scale(0.8)">{inner}</g></svg>\n'
for d in (os.path.join(ROOT, 'favicon', 'favicon.svg'), os.path.join(ROOT, 'favicon', 'favicon-16.svg'), os.path.join(ROOT, 'favicon.svg'), os.path.join(ROOT, 'favicon-16.svg')):
    open(d, 'w').write(svg)

# ---------------------------------------------------------------- social share images
copy(k('04_Web_and_Favicons', 'SWK_OG_Share_Banner_1200x630.jpg'), os.path.join(ROOT, 'brand', 'site', 'og-default.jpg'))
Image.open(k('04_Web_and_Favicons', 'SWK_OG_Share_Banner_1200x630.jpg')).save(os.path.join(ROOT, 'og.png'))

# ---------------------------------------------------------------- older file names still referenced in code: new artwork
LIGHT_ICON = k(T, 'SWK_Icon_LightBG_Primary_2048px.png')
DARK_ICON = k(T, 'SWK_Icon_DarkBG_Primary_2048px.png')
LIGHT_LOGO = k(T, 'SWK_Logo_Horizontal_LightBG_Primary_4K.png')
DARK_LOGO = k(T, 'SWK_Logo_Horizontal_DarkBG_Primary_4K.png')
B = os.path.join(ROOT, 'brand')
png(LIGHT_LOGO, os.path.join(B, 'web', 'swk-logo-light.webp'), 1600)
png(DARK_LOGO, os.path.join(B, 'web', 'swk-logo-dark.webp'), 1600)
png(LIGHT_ICON, os.path.join(B, 'web', 'swk-icon-192.webp'), 192)
png(LIGHT_ICON, os.path.join(B, 'web', 'swk-icon.png'), 1024)
png(LIGHT_LOGO, os.path.join(B, 'web', 'swk-wordmark-light.png'), 1600)
png(DARK_LOGO, os.path.join(B, 'web', 'swk-wordmark-dark.png'), 1600)
png(LIGHT_ICON, os.path.join(B, 'os', 'SWK_Emblem_Transparent_1024.png'), 1024)
copy(k('01_SVG_Vectors', 'SWK_Icon_LightBG_Primary.svg'), os.path.join(B, 'os', 'SWK_Emblem_Transparent.svg'))
copy(k('01_SVG_Vectors', 'SWK_Icon_LightBG_Primary.svg'), os.path.join(B, 'swk-properties-emblem.svg'))
copy(k('01_SVG_Vectors', 'SWK_Icon_LightBG_Primary.svg'), os.path.join(B, 'swk-mark.svg'))
png(LIGHT_ICON, os.path.join(B, 'swk-mark.png'), 1024)
# the 8K emblem (7680 px) is committed already rendered from the vector icon (sharp); only fall back to upscaling when it is missing
if not os.path.exists(os.path.join(B, 'swk-emblem-8k-transparent.png')):
    Image.open(LIGHT_ICON).convert('RGBA').resize((7680, 7680), Image.LANCZOS).save(os.path.join(B, 'swk-emblem-8k-transparent.png'))
png(LIGHT_LOGO, os.path.join(B, 'swk-wordmark-8k-transparent.png'), 4000)
png(DARK_LOGO, os.path.join(B, 'swk-wordmark-light-8k-transparent.png'), 4000)
png(LIGHT_LOGO, os.path.join(B, 'swk-logo-gold.png'), 2000)
png(LIGHT_LOGO, os.path.join(B, 'swk-logo.png'), 2000)
png(LIGHT_LOGO, os.path.join(ROOT, 'swk-logo.png'), 1200)
png(LIGHT_LOGO, os.path.join(B, 'logo-primary.png'), 2000)
fav.save(os.path.join(B, 'swk-app-icon.png')); fav.save(os.path.join(B, 'swk-app-icon-rounded.png'))
# the document watermark: the emblem, very light
wm = Image.open(os.path.join(docx, 'word', 'media', 'image2.png')).convert('RGBA'); wm.save(os.path.join(B, 'swk-watermark.png'))
print('brand v2 installed in', os.path.abspath(OUT))
