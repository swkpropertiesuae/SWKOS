"""Small HTML helpers for the SWK OS Owner's Book. Content lives in content.py."""
import html

E = html.escape

def esc(s):
    """Escape, but allow **bold** and `code` shorthand."""
    s = E(s)
    out, b = [], False
    parts = s.split('**')
    for i, p in enumerate(parts):
        out.append(p if i == 0 else (('<b>' if i % 2 else '</b>') + p))
    s = ''.join(out)
    parts = s.split('`')
    s = ''.join(p if i == 0 else (('<code>' if i % 2 else '</code>') + p) for i, p in enumerate(parts))
    return s

def browser(url, img, alt, marks=None, tall=False):
    m = ''
    for (x, y, n) in (marks or []):
        m += f'<span class="mk" style="left:{x}%;top:{y}%">{n}</span>'
    return (f'<div class="browser{" tall" if tall else ""}"><div class="bar"><i></i><i></i><i></i>'
            f'<span class="url">os.swk.properties{E(url)}</span></div>'
            f'<div class="shot"><img src="{img}" alt="{E(alt)}">{m}</div></div>')

def phone(img, alt, cap='', marks=None):
    m = ''
    for (x, y, n) in (marks or []):
        m += f'<span class="mk" style="left:{x}%;top:{y}%">{n}</span>'
    c = f'<div class="pcap">{esc(cap)}</div>' if cap else ''
    return f'<figure class="phone"><div class="pf"><div class="shot"><img src="{img}" alt="{E(alt)}">{m}</div></div>{c}</figure>'

def legend(items):
    return '<ol class="legend">' + ''.join(f'<li><b>{esc(a)}</b> {esc(b)}</li>' for a, b in items) + '</ol>'

def bullets(items, cls=''):
    return f'<ul class="{cls}">' + ''.join(f'<li>{esc(i)}</li>' for i in items) + '</ul>'

def steps(items):
    return '<ol class="steps">' + ''.join(f'<li>{esc(i)}</li>' for i in items) + '</ol>'

def box(kind, title, body):
    if isinstance(body, list):
        body = bullets(body)
    else:
        body = f'<p>{esc(body)}</p>'
    return f'<div class="box {kind}"><div class="bt">{E(title)}</div>{body}</div>'

def table(head, rows, cls=''):
    h = ''.join(f'<th>{esc(c)}</th>' for c in head)
    r = ''.join('<tr>' + ''.join(f'<td>{esc(str(c))}</td>' for c in row) + '</tr>' for row in rows)
    return f'<table class="{cls}"><thead><tr>{h}</tr></thead><tbody>{r}</tbody></table>'
