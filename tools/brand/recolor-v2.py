#!/usr/bin/env python3
"""Re-point the old SWK petrol & brass palette to the 2026 identity (navy #101823, brand blue #235576, steel #295673).
Gold accents used on dark backgrounds become a light brand blue (#8ec0e2) so they stay readable.
Run from the repository root:  python3 tools/brand/recolor-v2.py
"""
import os, re

HEX = {
    '0f2a33': '101823', '163a45': '1c2a3a', '0a1e25': '0b121b', '0b2027': '101823',
    'd4a752': '8ec0e2', 'd4a955': '8ec0e2', 'e0b868': 'a9cfe9', 'ebc97c': 'b9d8ee',
    '9a7228': '235576', 'c89b3c': '2f6d96', '8a621c': '235576', '7a5518': '1d4a68', '1e4e68': '235576',
    'fbf8f1': 'eef4f9', 'f4f0e8': 'eef3f8', 'c9a96e': '235576', '112d23': '101823', '5f5549': '4c5a65',
}
RGBA = [
    (r'rgba\(\s*212\s*,\s*167\s*,\s*82\s*,', 'rgba(142, 192, 226,'),
    (r'rgba\(\s*154\s*,\s*114\s*,\s*40\s*,', 'rgba(35, 85, 118,'),
    (r'rgba\(\s*138\s*,\s*98\s*,\s*28\s*,', 'rgba(35, 85, 118,'),
]
SKIP = {os.path.join('src', 'web', 'components', 'ui', 'corbel-sales-dashboard.tsx')}  # has its own palettes
pat = re.compile(r'(?<![0-9a-fA-F])(' + '|'.join(HEX) + r')(?![0-9a-fA-F])', re.I)
changed = 0
for base, _, files in os.walk('src'):
    for f in files:
        if not f.endswith(('.ts', '.tsx', '.css')): continue
        p = os.path.join(base, f)
        if p in SKIP: continue
        s = open(p, encoding='utf-8').read()
        def sub(m):
            old = m.group(1); new = HEX[old.lower()]
            return new.upper() if old.isupper() else new
        t = pat.sub(sub, s)
        for a, b in RGBA: t = re.sub(a, b, t)
        if t != s:
            open(p, 'w', encoding='utf-8').write(t); changed += 1
print('files recoloured:', changed)
