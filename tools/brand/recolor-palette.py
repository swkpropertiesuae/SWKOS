#!/usr/bin/env python3
"""
Move SWK OS onto the brand kit palette (SWK_Properties_Complete_Brand_Kit.zip):
  Deep Abyssal Midnight #071324 · Deep Navy Ink #0A192F · Royal Sapphire #144272
  Architectural Cerulean #2C74B3 · Frosted Glacier Sky #72BFE8 · Pure White

  python3 tools/brand/recolor-palette.py            # rewrite in place
  python3 tools/brand/recolor-palette.py --dry-run  # count only

The previous brand colours (navy #101823, blue #235576, steel #295673, light accent #8EC0E2) are replaced
everywhere. Older leftovers (petrol, brass/gold, warm ivory) are replaced too, except inside the optional
named themes people choose on purpose (Customise UI presets, brochure presets), which keep their own colours.
"""
import os, re, sys

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
DRY = '--dry-run' in sys.argv

CURRENT = {
    '101823': '0A192F', '235576': '144272', '295673': '2C74B3', '8ec0e2': '72BFE8', 'b9d8ee': 'B3DCF4', 'd6dee6': 'D5E3EE',
}
LEGACY = {
    # petrol / old navies
    '0f2a33': '0A192F', '0b1f2a': '071324', '0b1824': '071324', '16363f': '144272', '1c2a3a': '12284A',
    # brass / gold accents -> glacier / cerulean
    'd4a752': '72BFE8', 'd9b56d': '8ACBEE', 'f3d289': 'B3DCF4', 'f3d27a': 'B3DCF4', '9a7228': '2C74B3',
    '8a621c': '144272', 'd4b672': '72BFE8', 'b78328': '2C74B3', 'c8a962': '72BFE8', 'ebc97c': '72BFE8', '12303a': '0A192F',
    # warm ivory surfaces -> cool white
    'f8f5ef': 'F4F8FC', 'e6e0d4': 'DCE6F0', 'faf4ee': 'F5F9FD',
}
RGB = {(16, 24, 35): (10, 25, 47), (35, 85, 118): (20, 66, 114), (142, 192, 226): (114, 191, 232), (41, 86, 115): (44, 116, 179)}
THEME_FILES = {'src/web/lib/uiCustomization.tsx', 'src/web/components/CustomiseUiControls.tsx', 'src/shared/brochure-theme.ts'}

TARGETS = ['src', 'tools/studio', 'public/brand/apps', 'index.html', 'public/manifest.webmanifest',
           'mobile/android/app/src/main/res/values', 'mobile/capacitor.config.ts', 'mobile/ios/App/App/Base.lproj']
EXT = ('.ts', '.tsx', '.css', '.py', '.svg', '.html', '.webmanifest', '.xml', '.storyboard', '.json', '.mjs', '.js')


def hex_sub(text, table):
    def rep(m):
        h = m.group(2).lower()
        if h not in table:
            return m.group(0)
        new = table[h]
        return m.group(1) + (new.lower() if m.group(2).islower() else new)
    return re.sub(r'(#|\\#)([0-9a-fA-F]{6})(?![0-9a-fA-F])', rep, text)


def bare_hex_sub(text, table):
    # Word / PowerPoint / pdf libraries take colours as quoted hex without '#'
    def rep(m):
        h = m.group(2).lower()
        if h not in table:
            return m.group(0)
        return m.group(1) + (table[h].lower() if m.group(2).islower() else table[h]) + m.group(3)
    return re.sub(r"(['\"])([0-9a-fA-F]{6})(['\"])", rep, text)


def frac_sub(text):
    # pdf-lib colours: rgb(16 / 255, 24 / 255, 35 / 255)
    def rep(m):
        t = tuple(int(m.group(i)) for i in (1, 2, 3))
        n = RGB.get(t)
        return m.group(0) if not n else f'rgb({n[0]} / 255, {n[1]} / 255, {n[2]} / 255)'
    return re.sub(r'rgb\(\s*(\d+)\s*/\s*255\s*,\s*(\d+)\s*/\s*255\s*,\s*(\d+)\s*/\s*255\s*\)', rep, text)


def rgb_sub(text):
    def rep(m):
        t = tuple(int(x) for x in m.group(2).split(','))
        n = RGB.get(t)
        return m.group(0) if not n else f'{m.group(1)}{n[0]}, {n[1]}, {n[2]}'
    return re.sub(r'(rgba?\(\s*)(\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3})', rep, text)


files = []
for t in TARGETS:
    p = os.path.join(ROOT, t)
    if os.path.isfile(p):
        files.append(p)
    else:
        for d, _, fs in os.walk(p):
            files += [os.path.join(d, f) for f in fs if f.endswith(EXT)]

changed = 0
for p in files:
    rel = os.path.relpath(p, ROOT).replace(os.sep, '/')
    try:
        s = open(p, encoding='utf8').read()
    except UnicodeDecodeError:
        continue
    n = hex_sub(s, CURRENT if rel in THEME_FILES else {**CURRENT, **LEGACY})
    n = bare_hex_sub(n, CURRENT if rel in THEME_FILES else {**CURRENT, **LEGACY})
    n = frac_sub(n)
    n = rgb_sub(n)
    if n != s:
        changed += 1
        if not DRY:
            open(p, 'w', encoding='utf8').write(n)
print(f'{"would change" if DRY else "changed"} {changed} files')
