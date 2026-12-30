"""out/index.html: every project, searchable; staff type their name once and copy links under it."""
import json,sys,html
R=__import__('os').environ['LAUNCH_DIR']+'/'; sys.path.insert(0,R+'gen')
from words import *; import page as PG
e=html.escape; A=json.load(open(R+'gen/data.json')); devs={}
for a in A: devs.setdefault(a['dev'] or 'Other',[]).append(a)
def first(a):
    v=min((u['price'] for u in a.get('units') or a['prices']),default=0)
    if a.get('units'): return v,f'From {aed(v)}, price list'
    if v: u=min(a['prices'],key=lambda p:p['price'])['unit']; return v,f'{u} {aed(v)}, typical price'
    if a['start']: return a['start'],f"From {aed(a['start'])}, advertised"
    return 0,'Ask for the price'
def card(a):
    v,t=first(a); s=a['slug']; f=' '.join([a['title'],a['name'],a['area'],a['dev'],a['things']]).lower()
    return f'<li data-f="{e(f)}" data-d="{e(a["dev"] or "Other")}" data-p="{v}" data-s="{a["sales"]}" data-h="{(a["hand"] or {}).get("iso","9999")}"><a href="{s}/"><img src="{s}/p01s.webp" alt="" loading="lazy" width="800" height="560"><h2>{e(a["name"])}</h2></a><p>{e(a["things"])}{f" by {e(a["dev"])}" if a["dev"] else ""}, {e(a["area"])}</p><p><b>{e(t)}</b></p><p class="small">{e((planline(a)+" payment plan") if a["plan"] else "Payment plan on request")}. {e(("Handover "+a["hand"]["text"]) if a["hand"] else "Handover date on request")}.</p><button class="chip" data-copy="{s}">Copy link</button></li>'
opts=''.join(f'<option value="{e(d)}">{e(d)} ({len(L)})</option>' for d,L in sorted(devs.items(),key=lambda x:(x[0]=='Other',-len(x[1]),x[0])))
css='''.home{padding-top:120px}.home h1{font-size:clamp(2.6rem,6.5vw,5.4rem)}
.find{position:sticky;top:72px;z-index:20;background:var(--sky);padding:18px var(--pad);display:grid;grid-template-columns:2fr 1.4fr 1.2fr 1.4fr;gap:16px}.find .field label{margin-bottom:4px;font-size:15px}.find .field input,.find .field select{height:50px;border-color:#6B9DB9}
.all{list-style:none;margin:0;padding:0;display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,330px),1fr));gap:54px 28px}.all img{width:100%;height:auto;aspect-ratio:10/7;object-fit:cover;background:var(--sky)}.all a{color:inherit;text-decoration:none}.all a:hover h2{text-decoration:underline;text-decoration-thickness:1px}.all h2{font-size:1.65rem;margin:16px 0 6px}.all .chip{margin-top:14px}.all p{line-height:1.5}
.none{font-size:1.2rem;padding:20px 0}[hidden]{display:none!important}
@media(max-width:820px){.find{position:static;grid-template-columns:1fr 1fr}.find .field:first-child,.find .field:last-child{grid-column:1/-1}.home{padding-top:96px}}'''
js='''(function(){var L=[].slice.call(document.querySelectorAll('.all li')),q=document.getElementById('q'),d=document.getElementById('dv'),o=document.getElementById('so'),w=document.getElementById('me'),n=document.getElementById('n'),U=document.querySelector('.all');
try{w.value=localStorage.getItem('by')||''}catch(e){}
function by(){return w.value.normalize('NFC').replace(/[^\\p{L}\\p{M} .'\\u2019-]/gu,'').replace(/\\s+/g,' ').trim().slice(0,40)}
function run(){var t=q.value.toLowerCase().split(/\\s+/).filter(Boolean),c=0;L.forEach(function(l){var ok=(!d.value||l.dataset.d===d.value)&&t.every(function(x){return l.dataset.f.indexOf(x)>-1});l.hidden=!ok;c+=ok});n.textContent=c===L.length?'':c+(c===1?' project':' projects');document.querySelector('.none').hidden=c>0;
var k=o.value;L.slice().sort(function(a,b){return k==='p'?(+a.dataset.p||9e15)-(+b.dataset.p||9e15):k==='h'?(a.dataset.h<b.dataset.h?-1:a.dataset.h>b.dataset.h?1:0):b.dataset.s-a.dataset.s}).forEach(function(l){U.append(l)})}
function links(){var b=by(),s=b?'?by='+encodeURIComponent(b):'';try{localStorage.setItem('by',b)}catch(e){}L.forEach(function(l){var a=l.querySelector('a');a.href=l.querySelector('[data-copy]').dataset.copy+'/'+s})}
q.oninput=d.onchange=o.onchange=run;w.oninput=links;links();run();
U.onclick=function(e){var b=e.target.closest('[data-copy]');if(!b)return;var u=b.closest('li').querySelector('a').href,done=function(t){b.textContent=t;setTimeout(function(){b.textContent='Copy link'},1800)};navigator.clipboard?navigator.clipboard.writeText(u).then(function(){done('Copied')},function(){prompt('Copy this link',u)}):prompt('Copy this link',u)}})();'''
h=f'''<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>New projects in Dubai | SWK Properties</title><meta name="description" content="{len(A)} off-plan projects in Dubai, each with a film, brochure, presentation and payment plan."><meta name="robots" content="noindex,nofollow"><meta name="theme-color" content="#BFE4F9"><meta property="og:title" content="New projects in Dubai | SWK Properties"><meta property="og:image" content="{PG.BASE}{A[0]['slug']}/og.jpg"><link rel="icon" href="_a/icon.png"><link rel="stylesheet" href="_a/page.css?{PG.VER}"><style>{css}</style></head><body>
<header class="top on"><a class="mark" href="./" aria-label="SWK Properties, all projects"><img src="_a/logo.svg" alt="SWK Properties" width="101" height="46"></a><nav aria-label="Contact" style="display:flex"><a class="btn" style="display:inline-flex" href="https://wa.me/971551554680">{PG.WA}WhatsApp</a></nav></header>
<main><section class="home" style="padding-bottom:40px"><div class="wrap"><h1>New projects in Dubai</h1><p class="lead">{len(A)} off-plan projects that buyers are choosing now. Each page has a film, a brochure, a presentation and the payment plan.</p></div></section>
<div class="find"><div class="field"><label for="q">Search by project, area or developer</label><input id="q" type="search" autocomplete="off"></div><div class="field"><label for="dv">Developer</label><select id="dv"><option value="">All developers</option>{opts}</select></div><div class="field"><label for="so">Show first</label><select id="so"><option value="s">Most sales</option><option value="p">Lowest price</option><option value="h">Earliest handover</option></select></div><div class="field"><label for="me">Your name on links you share</label><input id="me" autocomplete="name" placeholder="{WHO}" maxlength="40"></div></div>
<section style="padding-top:28px"><div class="wrap"><p id="n" class="small" aria-live="polite" style="min-height:1.6em;margin-bottom:12px"></p><p class="none" hidden>No project matches. Try a shorter word, or message us and we find it for you.</p><ul class="all">{"".join(card(a) for a in A)}</ul></div></section></main>
<footer><div class="wrap"><img src="_a/logo.svg" alt="SWK Properties" width="140" height="64"><div><p>{WHO}, <a href="tel:+971551554680">{TEL}</a>, <a href="mailto:{MAIL}">{MAIL}</a></p><p>Sales and prices: Dubai Real Estate Data, based on Dubai Land Department open data to {TO}. Prices are the middle of registered sales, not an offer. Payment plans: advertised plans, checked {CHECKED}. Confirm both before you book. Pictures are the developers’ images.</p><p>SWK Properties LLC, RERA ORN 51517, licence 1511391. {ADDR}.</p></div></div></footer><script>{js}</script></body></html>'''
open(R+'out/index.html','w').write(h); print('index',len(h))
