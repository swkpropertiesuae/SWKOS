"""Writes out/<slug>/index.html for every project, and the list page."""
import json,os,sys,html
R=__import__('os').environ['LAUNCH_DIR']+'/'; sys.path.insert(0,R+'gen')
from words import *; from map import xy
MAP=json.load(open(R+'gen/map.json')); BASE='https://projects.swk.properties/'; VER=os.environ.get('VER','1')
LM=[('Burj Khalifa and Dubai Mall',25.1960,55.2790),('Dubai International Airport',25.2470,55.3570),('Al Maktoum International Airport',24.8860,55.1590),('Dubai Marina',25.0790,55.1400),('Palm Jumeirah',25.1170,55.1330),('Business Bay',25.1850,55.2660),('DIFC',25.2110,55.2820),('Mall of the Emirates',25.1180,55.2000),('Burj Al Arab',25.1390,55.1890),('Expo City Dubai',24.9620,55.1510),('Global Village',25.0720,55.3070),('Dubai Hills Mall',25.1000,55.2390),('Dubai Creek Harbour',25.2060,55.3440),('IMG Worlds of Adventure',25.0810,55.3180),('Dubai Miracle Garden',25.0600,55.2440),('Kite Beach',25.1640,55.2100),
('Sharjah International Airport',25.3262,55.5150),('Sahara Centre',25.2979,55.3744),('City Centre Al Zahia',25.3169,55.4557),('City Centre Ajman',25.3997,55.4791),('Al Zorah Golf Club',25.4260,55.4982),('Sharjah Mega Mall',25.3448,55.3987),('Al Mamzar Beach Park',25.3102,55.3504)]
SHORT={'Burj Khalifa and Dubai Mall':'Burj Khalifa','Dubai International Airport':'Dubai airport','Al Maktoum International Airport':'Al Maktoum airport','Sharjah International Airport':'Sharjah airport'}
e=html.escape
WA='<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2Zm0 18.2c-1.5 0-3-.4-4.2-1.2l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2Zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8s-.4-.1-.6.1-.6.8-.8 1-.3.2-.5.1a6.700 6.700 0 0 1-3.300-2.900c-.3-.4.2-.4.7-1.300.1-.2 0-.3 0-.4l-.8-1.800c-.2-.5-.4-.4-.6-.4h-.5a1 1 0 0 0-.7.3 3 3 0 0 0-.9 2.200c0 1.300.9 2.500 1.100 2.700s1.800 2.800 4.500 3.900c1.600.7 2.300.7 3.100.6.5-.1 1.500-.6 1.700-1.200s.2-1.100.2-1.200-.2-.2-.4-.3Z"/></svg>'
PLAY='<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M7 4.500v15l13-7.500z"/></svg>'
def mb(p): n=os.path.getsize(p); return f'{n/1e6:.1f} MB' if n>=1e5 else f'{max(1,round(n/1e3))} KB'
def tower(villa):
    o=[]
    if villa:
        W,H=400,520; cw,ch=200,104; o.append(f'<rect x="0" y="{H-2}" width="{W}" height="2" fill="#2F5F8F"/>')
        for i in range(10):
            x=(i%2)*cw+12; y=H-2-(i//2+1)*ch+12; o.append(f'<rect x="{x}" y="{y+12}" width="{cw-24}" height="{ch-14}" fill="#fff" stroke="#A9C9DC" stroke-width="1.500"/><rect x="{x-5}" y="{y+5}" width="{cw-14}" height="7" fill="#2F5F8F"/>')
        for i in range(100):
            h=i//10; j=i%10; x=(h%2)*cw+12+12+(j%5)*31.500; y=H-2-(h//2+1)*ch+12+12+(44 if j<5 else 10); o.append(f'<rect class="w" x="{x:.1f}" y="{y}" width="24" height="26"/>')
        return W,H,''.join(o)
    W,H=250,620; o.append(f'<rect x="118" y="0" width="14" height="16" fill="#2F5F8F"/><rect x="8" y="16" width="234" height="8" fill="#2F5F8F"/><rect x="14" y="24" width="222" height="{H-26}" fill="#fff" stroke="#A9C9DC" stroke-width="1.500"/><rect x="0" y="{H-2}" width="{W}" height="2" fill="#2F5F8F"/>')
    for i in range(100): o.append(f'<rect class="w" x="{26+(i%5)*41}" y="{H-32-(i//5)*29:.0f}" width="34" height="18"/>')
    return W,H,''.join(o)
def mapsvg(a,mx=26):
    px,py=a['pin']; tr={d['n']:i for i,d in enumerate(a['drive'])}; o=[]; taken=[]
    def box(x,y,t,sz,end): w=len(t)*sz*.55; return (x-w-14 if end else x+14,y-sz,x-14 if end else x+14+w,y+8)
    hit=lambda b:any(b[0]<c[2] and c[0]<b[2] and b[1]<c[3] and c[1]<b[3] for c in taken)
    endp=px>640; lab=a['name'] if len(a['name'])<mx else 'The project'; taken+= [(px-24,py-24,px+24,py+24),box(px,py,lab,52,endp)]
    for n,la,lo in LM:
        if n not in tr: continue
        x,y=xy(la,lo,bool(a.get('north'))); t=SHORT.get(n,n); end=x>760; b=box(x,y+8,t,37,end); key=len(taken)<6 and n in('Burj Khalifa and Dubai Mall','Palm Jumeirah','Dubai Marina','Dubai International Airport','Al Maktoum International Airport','Expo City Dubai','Global Village','Sharjah International Airport','City Centre Ajman') and not hit(b)
        if key: taken.append(b)
        o.append(f'<g id="t{tr[n]}"{" class=key" if key else ""}><path class="ln" d="M{px} {py}L{x:.0f} {y:.0f}"/><circle class="dot" cx="{x:.0f}" cy="{y:.0f}" r="8"/><text x="{x+(-16 if end else 16):.0f}" y="{y+9:.0f}"{" text-anchor=end" if end else ""}>{e(t)}</text></g>')
    return f'<svg viewBox="0 0 {MAP["w"]} {MAP["h"]}" role="img" aria-label="Map of {city(a)} with {e(a["name"])} marked"><rect width="100%" height="100%" fill="#BFE4F9"/><use href="../_a/map{"-north" if a.get("north") else ""}.svg#land"/>{"".join(o)}<g class="me"><circle cx="{px}" cy="{py}" r="24" fill="#2F5F8F" stroke="#fff" stroke-width="5"/><circle cx="{px}" cy="{py}" r="8" fill="#fff"/><text x="{px+(-36 if endp else 36)}" y="{py+13}"{" text-anchor=end" if endp else ""}>{e(lab)}</text></g></svg>'
def rowsplit(n):
    out=[]; k=0; pat=['r3','r2','r2 b','r3','r2 b']
    while n>0:
        p=pat[k%5]; c=3 if p=='r3' else 2
        if n==1: out.append(('r1',1)); n=0
        elif n<c or n-c==1 and c==3 and n==4: out.append(('r2',2)); n-=2
        else: out.append((p,c)); n-=c
        k+=1
    return out
def page(a,M):
    s=a['slug']; d=R+f'out/{s}/'; n=e(a['name']); note=picNote(a); m=M[s]; own=single(a); mon=months(a) if own else 0
    alt=lambda i:e(f"{a['name']}, {note[0].lower()+note[1:]}" + (f' {i}' if len(a['pics'])>1 else ''))
    big=lambda src,al,st,cls='':f'data-big="{src}" data-alt="{al}" data-set="{st}"'
    has=lambda f:os.path.exists(d+f)
    # homes
    H=''; opts=[]
    if a.get('units'):
        cats=[('all','All homes'),('studio','Studios'),('1','1 bedroom'),('2','2 bedrooms'),('3','3 bedrooms'),('ph','Penthouses')]; rows=[]
        for i,u in enumerate(a['units']):
            nm=u['name']+(' with ocean view' if u['views']==['ocean'] and 'Ocean' not in u['name'] else ', panoramic view' if u['views']==['panoramic'] else ', skyline view' if u['views']==['skyline'] else ''); opts.append((nm,u['price'])); f=m['plans'][u['plans'][0]]; sz=f"{u['area'][0]:,}"+(f" to {u['area'][1]:,}" if u['area'][1]!=u['area'][0] else '')+' sq ft'
            rows.append(f'<div class="unit pl" data-kind="{u["cat"]}" data-price="{u["price"]}"><button class="thumb" {big(f,e(u["name"]+" floor plan"),"plan")} aria-label="Open the floor plan of {e(u["name"])}"><img src="{f}" alt="" loading="lazy"></button><div><h3>{e(u["name"])}</h3><span class="small">{e(", ".join([v.capitalize()+" view" if len(u["views"])==1 else v for v in u["views"]]+([u["lvl"]] if u["lvl"] else [])).capitalize())}</span></div><div>{sz}<span class="small">{e(", ".join(u["feat"]))}</span></div><div class="cost">{aed(u["price"])}<span class="small">start price<span class="flag">Above your budget</span></span></div><button class="btn alt" data-home="{e(nm)}" data-i="{i}">See payments</button></div>')
        lo,hi=min(u['price'] for u in a['units']),max(u['price'] for u in a['units'])
        H=f'<h2>Every home on the price list</h2><p class="lead">Start prices from the developer’s list, checked {CHECKED}. Tap a floor plan to see it large.</p><div class="chips" style="margin-top:28px" role="group" aria-label="Show">'+''.join(f'<button class="chip" data-cat="{k}" aria-pressed="{"true" if k=="all" else "false"}">{v}</button>' for k,v in cats)+'</div>'
    elif a['prices']:
        rows=[]
        for i,p in enumerate(a['prices']):
            opts.append((p['unit'],p['price'])); rows.append(f'<div class="unit" data-price="{p["price"]}"><div><h3>{e(p["unit"])}</h3><span class="small">{p["sales"]:,} registered sales</span></div><div>{f"About {p["sqft"]:,} sq ft" if p["sqft"] else ""}<span class="small">{f"{aed(p["psf"])} per sq ft" if p["psf"] else ""}</span></div><div class="cost">{aed(p["price"])}<span class="small">typical registered price<span class="flag">Above your budget</span></span></div><button class="btn alt" data-home="{e(p["unit"])}" data-i="{i}">{"See payments" if a["plan"] else "Ask about it"}</button></div>')
        lo,hi=min(p['price'] for p in a['prices']),max(p['price'] for p in a['prices'])
        H=f'<h2>What buyers paid</h2><p class="lead">{priceNote(a)}{f" The developer’s advertised start price is {aed(a["start"])}, checked {CHECKED}." if a["start"] else ""}</p>'
        if a['few']: rows.append(f'<p class="small" style="margin-top:18px">{e(join(a["few"]))}: fewer than 10 sales, too few for a fair figure. Ask us for the price.</p>')
    else:
        rows=[]; H='<h2>Prices</h2><p class="lead">'+(f'The advertised start price is {aed(a["start"])}, checked {CHECKED}. ' if a['start'] else '')+f'The register shows {a["sales"]:,} sales here but not enough detail for a fair typical price. We send you the developer’s list.</p><div class="after"><a class="btn" data-wa href="#">{WA}Get the price list</a></div>'
        if a['start']: opts.append(('Start price',a['start']))
    if rows and hi>lo:
        st=next((x for x in(10000,25000,50000,100000,250000) if (hi-lo)/x<=80),500000); lo2=int(lo//st*st+st); hi2=int(-(-hi//st)*st); H+=f'<div class="budget"><label for="bud">Budget up to</label><input type="range" id="bud" min="{lo2}" max="{hi2}" step="{st}" value="{hi2}"><b id="budout" class="serif" style="font-size:1.6rem">{aed(hi2)}</b></div><p id="budn" class="small" aria-live="polite" style="min-height:1.6em"></p>'
    elif rows: H+='<div style="height:36px"></div>'
    H+=''.join(rows)
    if a['plans']:
        H+='<h3 class="sub">Floor plans</h3><div class="plans" tabindex="0" aria-label="Floor plans">'+''.join(f'<figure><button {big(m["plans"][p["f"]],e(p["name"]+(f", {p["sqft"]:,} sq ft" if p["sqft"] else "")),"plan")} aria-label="Open the {e(p["name"])} plan"><img src="{m["plans"][p["f"]]}" alt="{e(p["name"])} floor plan" loading="lazy"></button><figcaption>{e(p["name"])}<span>{f"{p["sqft"]:,} sq ft in total" if p["sqft"] else "Layout example"}</span></figcaption></figure>' for p in a['plans'])+'</div>'
    # payment
    villa=a['kind']=='Villa'; what='price'
    if a['plan']:
        tw,th,tr=tower(villa); start=opts[0][1] if opts else 1000000
        P=f'<div class="head"><h2>How you pay</h2><p class="lead">Each window is 1% of the price. {"The warm ones are" if any(x["k"] in("hand","after") for x in a["plan"]) else "They are"} paid {"when you get the keys" if any(x["k"]=="hand" for x in a["plan"]) else "over time"}{", or later" if any(x["k"]=="after" for x in a["plan"]) else ""}. Tap a step to see how far you are.</p></div><div class="tower"><svg viewBox="0 0 {tw} {th}" role="img" aria-label="{"Ten villas" if villa else "A tower"} with 100 windows. {e(", ".join(pct(x["p"])+" "+low(x["l"]) for x in a["plan"]))}.">{tr}</svg></div><div><div class="pick"><div class="field"><label for="sel">Home</label><select id="sel">'+(''.join(f'<option value="{i}" data-price="{v}" data-name="{e(k)}">{e(k)}</option>' for i,(k,v) in enumerate(opts)) or '<option value="0">Any home</option>')+f'</select></div><div class="field"><label for="price">Price in AED</label><input id="price" inputmode="numeric" autocomplete="off" value="{start:,.0f}"></div></div><ol class="steps">'
        for x in a['plan']: P+=f'<li><button aria-pressed="false"><span class="p">{pct(x["p"])}</span><span><b>{e(x["l"])}</b>{"<span class=\"small m\"></span>" if own is x else ""}{f"<span class=\"small\">{e(a["hand"]["text"])}</span>" if x["l"]=="On handover" and a["hand"] else ""}</span><span class="a"></span></button></li>'
        P+=f'</ol><div class="also"><div><span>Dubai Land Department fee, 4%, usually paid on booking</span><span id="dld"></span></div><div class="t"><span>Price and fee together</span><span id="all"></span></div></div><p class="small">Advertised plan, checked {CHECKED}. {e(altnote(a))} The developer sets the exact dates.</p><div class="after">'+(f'<a class="btn alt" href="payment-plan.pdf" download="{e(a["name"])} payment plan.pdf">Download the payment plan</a>' if has('payment-plan.pdf') else '')+f'<a class="btn" data-wa href="#">{WA}Ask for the dates</a></div></div>'
    else: P=f'<div class="head"><h2>How you pay</h2><p class="lead">We found no published payment plan for {n}. Ask us and we get the current one from the developer.</p><div class="after"><a class="btn" data-wa href="#">{WA}Ask for the payment plan</a></div></div>'
    # pictures
    G='';k=0; np_=len(a['pics']); seq=(list(range(3,np_+1))+[2,1]) if np_>=6 else list(range(1,np_+1))
    for cls,c in rowsplit(np_):
        G+=f'<div class="row {cls}">'
        for j in range(c): i=seq[k]; k+=1; f=f'p{i:02d}.jpg'; G+=f'<button {big(f,e(a['name']+', '+note[0].lower()+note[1:]),"pic")} aria-label="Open picture {i}"><img src="{f[:-4]}s.webp" srcset="{f[:-4]}s.webp 800w, {f} 1600w" sizes="{"(max-width:820px) 100vw, 66vw" if cls=="r1" or j==0 else "(max-width:820px) 50vw, 40vw"}" alt="{alt(i)}" loading="lazy"></button>'
        G+='</div>'
    L=''
    if a['amen']:
        L=f'<section class="life"><div class="wrap"><h2>What you get</h2><p class="lead">{(e(a["amenShared"])+". ") if a["amenShared"] else ""}Tap what matters to you. We add it to your message.</p><div class="groups">'+''.join(f'<div class="group"><h3>{k}</h3><div class="chips">'+''.join(f'<button class="chip" data-like="{e(low(x))}" aria-pressed="false">{e(x)}</button>' for x in v)+'</div></div>' for k,v in a['amen'])+f'</div><p class="small" style="margin-top:18px">Collected from project pages on {CHECKED}. The developer can change them.</p></div></section>'
    dv=a['drive'][:10]; mx=max(x['m'] for x in dv)
    T=''.join(f'<li><button data-trip="{i}" aria-pressed="false"><span>{e(x["n"])}</span><b>{x["m"]} min</b><i><u style="width:{x["m"]/mx*100:.0f}%"></u></i></button></li>' for i,x in enumerate(dv))
    FL=[('brochure.pdf','Brochure','PDF, {} pages, the whole project to read or print','t-brochure.jpg'),('presentation.pptx','Presentation','PowerPoint, every word and table can be edited','t-deck.jpg'),('payment-plan.pdf','Payment plan','PDF, amounts for each home type','t-plan.jpg'),('film.mp4','Film','Wide, with music, for a screen or a call','t-film.jpg'),('reel.mp4','Reel','Tall, with music, for Instagram, TikTok and WhatsApp status','t-reel.jpg')]
    F=''.join(f'<li><img src="{t}" alt="" loading="lazy"><div><h3>{k}</h3><p class="small">{x.format(a.get("pages",8))}. {mb(d+f)}</p></div><a class="btn" href="{f}" download="{e(a["name"])} {k.lower()}.{f.split(".")[-1]}">Download<span class="sr"> the {k.lower()}</span></a></li>' for f,k,x,t in FL if has(f))
    built=a['built']; facts=f'<div><dt>{"Units" if a["homesWord"]=="units" else "Homes"} in the project</dt><dd>{a["homes"]:,}</dd></div>' if a['homes'] else ''
    if built is not None: facts+=f'<div><dt>Built so far</dt><dd>{f"{built:.0f}%" if built>=1 else "Not started, or under 1%"}, on {a["builtAsOf"]}<div class="prog"><i style="width:{max(built,.6):.1f}%"></i></div></dd></div>'
    facts+=f'<div><dt>Planned handover</dt><dd>{e(handfact(a))}</dd></div>'+(f'<div><dt>Developer</dt><dd>{e(a["dev"])}</dd></div>' if a['dev'] else '')
    data=json.dumps({'title':a['title'],'area':a['area'],'plan':[{'p':x['p'],'k':x['k']} for x in a['plan']],'months':mon,'reelPoster':'p02s.webp'},ensure_ascii=False).replace('<','\\u003c')
    desc=e(f"{tag(a)} {hand(a)} Prices, payment plan, film and brochure."); gm=f"https://www.google.com/maps/search/?api=1&query={a['geo'][0]},{a['geo'][1]}"
    vid=has('film.mp4') or os.environ.get('DRAFT')
    return f'''<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>{e(a["title"])}, {e(a["area"])} | SWK Properties</title>
<meta name="description" content="{desc}"><meta name="robots" content="noindex,nofollow"><meta name="theme-color" content="#BFE4F9"><meta name="format-detection" content="telephone=no">
<meta property="og:title" content="{e(a["title"])}, {e(a["area"])}"><meta property="og:description" content="{desc}"><meta property="og:image" content="{BASE}{s}/og.jpg"><meta property="og:type" content="website"><meta property="og:url" content="{BASE}{s}/"><meta name="twitter:card" content="summary_large_image">
<link rel="icon" href="../_a/icon.png"><link rel="preload" href="../_a/marcellus.woff2" as="font" type="font/woff2" crossorigin><link rel="stylesheet" href="../_a/page.css?{VER}"></head><body>
<header class="top"><a class="mark" href="#top" aria-label="SWK Properties, top of the page"><img src="../_a/logo.svg" alt="SWK Properties" width="101" height="46"></a><nav aria-label="Page"><a href="#homes">Prices</a><a href="#pay">Payment plan</a><a href="#pictures">Pictures</a><a href="#place">Location</a><a href="#files">Downloads</a><a class="btn" data-wa href="https://wa.me/971551554680">{WA}WhatsApp</a></nav></header>
<main id="top"><div class="cover"><img src="p01.jpg" srcset="p01s.webp 800w, p01.jpg 1600w" sizes="100vw" alt="{alt(1)}" fetchpriority="high"><span class="credit">{e(note)}</span><div class="plate"><h1>{n}</h1><p>{e(tag(a))}</p><div class="acts">{f'<a class="btn" id="watch" href="#see">{PLAY}Watch the film</a>' if vid else ''}<a class="btn alt" data-wa href="https://wa.me/971551554680">Get today’s prices</a></div></div></div>
<section class="reg"><div class="wrap"><div><p class="serif say">{e(say(a))}</p><p class="lead">{e(intro(a))}</p></div><dl class="facts">{facts}</dl></div></section>
{f'<section class="film" id="see"><div class="box"><video id="film" poster="p02.jpg" playsinline preload="none" aria-label="Film about {n}"></video><div class="cap"><h2>See {n} in {a["secs"]} seconds</h2><button class="btn play" id="play">{PLAY}Play with sound</button></div></div></section>' if vid else ''}
<section class="homes" id="homes"><div class="wrap">{H}</div></section>
<section class="pay" id="pay"><div class="wrap">{P}</div></section>
<section class="pics" id="pictures"><div class="headrow"><h2>{'A feel for the space' if a['illus'] else 'Look around'}</h2>{f'<p class="lead">{e(note)}. We send you the developer’s own pictures.</p>' if a['illus'] else f'<p class="lead">These show {e(a["family"])}, the community this tower is in.</p>' if a['family'] else ''}</div>{G}</section>
{L}
<section class="place" id="place"><div class="wrap"><div class="map">{mapsvg(a)}</div><div><h2>{e(a["area"])}</h2><p class="lead">By road in clear traffic{'' if a['geoOwn'] else ', from the middle of the area'}. Allow more time at rush hour.</p><ul class="trips">{T}</ul><div class="after"><a class="btn alt" href="{gm}" target="_blank" rel="noopener">Open in Google Maps</a></div></div></div></section>
<section class="files" id="files"><div class="wrap"><h2>Take it with you</h2><ul>{F}</ul></div></section>
<section class="ask" id="ask"><div class="wrap"><div><h2>Ask <span data-who>{WHO}</span></h2><a class="tel" href="tel:+971551554680">{TEL}</a><p class="lead">Ask for the price list, the payment dates, a viewing or a mortgage. We answer in WhatsApp or by phone.</p><address>SWK Properties LLC, RERA ORN 51517<br>{ADDR}<br><a href="mailto:{MAIL}">{MAIL}</a></address></div><div><p style="font-weight:700">What do you need?</p><div class="chips" role="group" aria-label="What do you need?"><button class="chip" data-topic="price" aria-pressed="true">Price list</button><button class="chip" data-topic="plan" aria-pressed="false">Payment dates</button><button class="chip" data-topic="visit" aria-pressed="false">Viewing or call</button><button class="chip" data-topic="loan" aria-pressed="false">Mortgage</button></div><div class="msg" id="msg" aria-live="polite"></div><div class="acts"><a class="btn" data-wa href="https://wa.me/971551554680">{WA}Send on WhatsApp</a><button class="btn alt" id="share">Share this page</button></div></div></div></section>
</main><footer><div class="wrap"><img src="../_a/logo.svg" alt="SWK Properties" width="140" height="64"><div>{''.join(f'<p>{e(x)}</p>' for x in disclaimer(a))}<p>SWK Properties LLC, RERA ORN 51517, licence 1511391.</p></div></div></footer>
<div class="bar"><a class="btn alt" href="tel:+971551554680">Call</a><a class="btn" data-wa href="https://wa.me/971551554680">{WA}WhatsApp us</a></div>
<dialog id="big" aria-label="Large picture"><img src="data:," alt=""><div class="ctl"><span id="cnt"></span><div><button class="btn alt" id="prev">Back</button><button class="btn alt" id="next">Next</button><button class="btn" id="shut">Close</button></div></div></dialog>
<script type="application/json" id="d">{data}</script><script src="../_a/page.js?{VER}" defer></script></body></html>'''
if __name__=='__main__':
    A=json.load(open(R+'gen/data.json')); M=json.load(open(R+'gen/media.json')); S=set(sys.argv[1:])
    open(R+'out/_a/map.svg','w').write(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {MAP["w"]} {MAP["h"]}"><g id="land"><path d="{MAP["land"]}" fill="#fff" fill-rule="evenodd"/><path d="{MAP["roads"]}" fill="none" stroke="#B9D3E2" stroke-width="3"/></g></svg>')
    for a in A:
        if S and a['slug'] not in S: continue
        a['secs']=round(4.2+3.1+3.2+3.2+3.7+(4 if a['prices'] or a['start'] or a.get('units') else 0)+(4.6 if a['plan'] else 0)); a['pages']=json.load(open(R+f'out/{a["slug"]}/n.json'))['pages'] if os.path.exists(R+f'out/{a["slug"]}/n.json') else 8
        open(R+f'out/{a["slug"]}/index.html','w').write(page(a,M))
    print('pages',len(S) or len(A))
