from lib import esc, browser, phone, legend, bullets, steps, box, table, E

CH = []  # (num, title, part) for the contents page

def part(num, title, sub, photo, chapters_hint):
    return (f'<section class="part" style="background-image:linear-gradient(180deg,rgba(9,24,30,.55),rgba(9,24,30,.92)),url(img/brand/{photo})">'
            f'<div class="pnum">PART {num:02d}</div><h1>{E(title)}</h1><p>{esc(sub)}</p>'
            f'<div class="phint">{esc(chapters_hint)}</div><span class="toc-mark">@@PART{num}@@</span></section>')

def chapter(num, title, intro, partno):
    CH.append((num, title, partno))
    return (f'<div class="chap"><div class="cnum">Chapter {num}</div><h2>{E(title)}</h2>'
            f'<p class="lead">{esc(intro)}</p><span class="toc-mark">@@CH{num}@@</span></div>')

def screen(title, url, img, what, how=None, check=None, tip=None, marks=None, leg=None, where=None, tall=False, keep=False):
    h = f'<div class="screen{" keep" if keep else ""}"><h3>{E(title)}</h3>'
    if where:
        h += f'<div class="where">Menu: {esc(where)} &nbsp;·&nbsp; Address: <code>{E(url)}</code></div>'
    h += browser(url, img, title, marks, tall)
    if leg:
        h += legend(leg)
    h += f'<p>{esc(what)}</p>'
    cols = ''
    if how:
        cols += f'<div><div class="lbl how">How to use it</div>{steps(how)}</div>'
    if check:
        cols += f'<div><div class="lbl chk">Cross-check</div>{bullets(check, "checks")}</div>'
    if cols:
        h += f'<div class="two">{cols}</div>'
    if tip:
        h += box('tip', 'Shameem\'s note', tip)
    return h + '</div>'

def mini(title, url, img, what, check=None, where=None):
    """Half-width card for smaller list screens; use two in a .pair."""
    h = f'<div class="mini"><h4>{E(title)}</h4>'
    if where:
        h += f'<div class="where">{esc(where)} · <code>{E(url)}</code></div>'
    h += browser(url, img, title)
    h += f'<p>{esc(what)}</p>'
    if check:
        h += bullets(check, 'checks small')
    return h + '</div>'

def pair(a, b):
    return f'<div class="pair">{a}{b}</div>'

def p(t):
    return f'<p>{esc(t)}</p>'

def h3(t):
    return f'<h3>{E(t)}</h3>'
