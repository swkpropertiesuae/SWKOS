"""Builds SWK-OS-Owners-Book.pdf.  Run from this folder:  python3 build.py
Needs: Chromium via Playwright (node), pdftotext (poppler), pdf-lib (repo node_modules)."""
import json, os, re, subprocess, sys
sys.path.insert(0, os.path.dirname(__file__))
import blocks
from content1 import front, part1, part2
from content2 import part2b, part3
from content3 import part4, part5, part6, part7, part8
from content4 import part9, part10, appendix, closing

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
PARTS = {1: 'Your first fifteen minutes', 2: "The Owner's desk", 3: 'Running sales and leasing', 4: 'Money, documents and compliance',
         5: 'People, field and office', 6: 'Marketing, AI and tools', 7: 'The control room', 8: 'SWK OS on your phone',
         9: 'Planning yourself', 10: 'What to cross-check', 11: 'Appendices'}

COVER = '''<section class="cover"><span class="nofoot">@@NOFOOT@@</span>
 <div class="cv-top"><img class="swk" src="img/brand/swk-logo-dark.png" alt="SWK Properties"><span class="tag">OWNER EDITION · CONFIDENTIAL</span></div>
 <div class="cv-main"><div class="k">SWK OS · WEB &amp; PHONE · WORKING MANUAL</div>
  <h1>The Owner&rsquo;s<br>Book of <span>SWK OS</span></h1>
  <div class="s">Every screen, every approval, every check. How to run SWK Properties from one desk in Dubai.</div><div class="cv-rule"></div></div>
 <div class="cv-foot"><div class="for">Prepared for<br><b>Mr. Shabib Siraj</b><br>Owner &amp; Managing Director · SWK Properties L.L.C</div>
  <div class="db"><img src="img/brand/db-wordmark.png" alt="DigitalBurj"><span>BY SHAMEEM HARFATH S M</span></div></div></section>'''


def toc(pages):
    h, last = '', None
    for num, title, partno in blocks.CH:
        if partno != last:
            last = partno
            label = 'APPENDIX' if partno == 11 else f'PART {partno:02d}'
            pg = pages.get(f'PART{partno}', '000')
            h += f'<div class="tp"><em>{label}</em><span style="flex:1">{PARTS[partno]}</span><span class="pg">{pg}</span></div>'
        pg = pages.get(f'CH{num}', '000')
        h += f'<div class="tc"><i>{num}</i><span>{title}</span><span class="dots"></span><span class="pg">{pg}</span></div>'
    return h


def html(pages):
    blocks.CH.clear()
    body = front() + part1() + part2() + part2b() + part3() + part4() + part5() + part6() + part7() + part8() + part9() + part10() + appendix() + closing().replace('<section class="closing">', '<section class="closing"><span class="nofoot">@@NOFOOT@@</span>')
    body = body.replace('@@TOC@@', toc(pages))
    return ('<!doctype html><html lang="en"><head><meta charset="utf-8"><title>SWK OS: The Owner\'s Book</title>'
            '<link rel="stylesheet" href="build/book.css"></head><body>' + COVER + body + '</body></html>')


def render(out):
    subprocess.run(['node', os.path.join(HERE, 'render.mjs'), os.path.join(ROOT, 'book.html'), out], check=True)


def markers(pdf):
    found, nofoot = {}, set()
    n = int(re.search(r'Pages:\s+(\d+)', subprocess.run(['pdfinfo', pdf], capture_output=True, text=True).stdout).group(1))
    for i in range(1, n + 1):
        t = subprocess.run(['pdftotext', '-f', str(i), '-l', str(i), pdf, '-'], capture_output=True, text=True).stdout
        for m in re.findall(r'@@((?:CH|PART)[A-Z0-9]+)@@', t):
            found.setdefault(m, i)
            if m.startswith('PART'):
                nofoot.add(i)
        if '@@NOFOOT@@' in t:
            nofoot.add(i)
    return found, nofoot, n


if __name__ == '__main__':
    tmp = os.path.join(ROOT, 'build', '.pass1.pdf')
    open(os.path.join(ROOT, 'book.html'), 'w').write(html({}))
    render(tmp)
    pages, nofoot, n = markers(tmp)
    open(os.path.join(ROOT, 'book.html'), 'w').write(html({k: str(v) for k, v in pages.items()}))
    final_raw = os.path.join(ROOT, 'build', '.pass2.pdf')
    render(final_raw)
    pages2, nofoot2, n2 = markers(final_raw)
    if pages2 != pages:
        print('WARNING: page numbers moved between passes', {k: (pages.get(k), v) for k, v in pages2.items() if pages.get(k) != v})
    out = os.path.join(ROOT, 'SWK-OS-Owners-Book.pdf')
    subprocess.run(['node', os.path.join(HERE, 'stamp.mjs'), final_raw, out, json.dumps(sorted(nofoot2))], check=True)
    os.remove(tmp); os.remove(final_raw)
    print('pages', n2, '->', out)
