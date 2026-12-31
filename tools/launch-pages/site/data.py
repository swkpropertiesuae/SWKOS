"""Writes what the site needs from the launch data: src/data/offplan.json, the pop-up projects and the picture files."""
import json,os,sys
R=os.environ['LAUNCH_DIR']+'/'; B=os.environ['SITE_BUILD']+'/'; sys.path.insert(0,R+'gen')
from words import *
A=json.load(open(R+'gen/data.json')); M=json.load(open(R+'gen/media.json')); H=json.load(open(R+'plate/homes.json')); X=json.load(open(os.path.dirname(os.path.abspath(__file__))+'/extra.json'))
import re
SL=set(d['slug'] for d in json.load(open(B+'src/data/developers.json')))|set(re.findall(r'slug: "([a-z0-9-]+)",\s*name:',open(B+'src/lib/developers.ts').read()))
LG={f.rsplit('.',1)[0]:'/img/developers/'+f for f in os.listdir(B+'public/img/developers')}
def logo(dev):
    k=(dev or '').lower().replace('dubai south properties','').split(' '); k=next((x for x in SL if k[0] and x.split('-')[0]==k[0] and x!='dubai-properties'),None); return k,LG.get(k)
mb=lambda n:f'{n/1e6:.1f} MB' if n>=1e5 else f'{max(1,round(n/1e3))} KB'
FL=[('film.mp4','Film','One minute, wide, with music and a narrator, for a screen or a call','t-film.jpg'),('reel.mp4','Reel','One minute, tall, with music and a narrator, for Instagram, TikTok and WhatsApp status','t-reel.jpg'),('poster.jpg','Poster','JPEG, 1080 by 1350, for a post, a message or print','t-poster.jpg'),('walk.mp4','Walkthrough','The first film about the project, with music','t-walk.jpg'),('brochure.pdf','Brochure','PDF, {} pages, the whole project to read or print','t-brochure.jpg'),('presentation.pptx','Presentation','PowerPoint, every word and table can be edited','t-deck.jpg'),('payment-plan.pdf','Payment plan','PDF, amounts for each home type','t-plan.jpg')]
def first(a):
    v=min((u['price'] for u in a.get('units') or a['prices']),default=0)
    if a.get('units'): return v,f'From {aed(v)}','price list'
    if v: u=min(a['prices'],key=lambda p:p['price'])['unit']; return v,f'{u} {aed(v)}','typical registered price' if isreg(a) else 'advertised start price'
    if a['start']: return a['start'],f"From {aed(a['start'])}",'advertised start price'
    return 0,'Price on request',''
MSG=X['messages']
def facts(a,homes):
    """What the message with the link says (src/shared/offplan-message.ts). Only what the page says too."""
    f=dict(title=a['title'],place=a['area']+', '+city(a),kind=a['kind'],homes=[h['name'] for h in homes],plan=[[s['p'],s['k']] for s in a['plan']],high=top(a,6))
    if len([x for _,v in a['amen'] for x in v])>len(f['high']): f['more']=True
    if a['amenShared']: f['shared']=True
    if a.get('adv'): f['from']=[[p['unit'],p['price']] for p in a['prices']]
    elif a['start']: f['start']=a['start']
    elif a['prices']: f['recent']=[[p['unit'],p['price']] for p in a['prices']]
    if done(a): x=f"{a['things'].lower()} in {a['area']}, {city(a)}, completed "; f['line']='Ready '+x+'in '+a['hand']['text'] if a['hand']['text'] else x[0].upper()+x[1:]+'and ready to move in'
    elif a['hand']: f['hand']=a['hand']['q']
    return {**f,**MSG.get(a['slug'],{})}
def one(a):
    s=a['slug']; d=R+f'out/{s}/'; m=M[s]; sl,lg=logo(a['dev']); note=picNote(a); v,pt,ps=first(a); own=single(a)
    files=[dict(url=f'/{s}/{f}',name=k,text=t.format(json.load(open(d+'n.json'))['pages'] if os.path.exists(d+'n.json') else 8),size=mb(os.path.getsize(d+f)),thumb=f"/{s}/{th.replace('.jpg','.webp')}") for f,k,t,th in FL if os.path.exists(d+f)]
    homes=[dict(k=h['k'],name=h['name'],sqft=h['sqft'],word=sizeword(a) if h['price'] else 'Size from',price=h['price'],sales=h['sales'],plan=f"/_h/{h['img']}.svg",d3=f"/_h/{h['img']}.webp",sheet=f"/{s}/home-{h['k']}.webp") for h in H[s]]
    return dict(slug=s,city=city(a),adv=bool(a.get('adv')),checked=ck(a),due=a.get('due'),facts=facts(a,homes),name=a['name'],title=a['title'],dev=a['dev'] or '',devSlug=sl,logo=lg,area=a['area'],kind=a['kind'],things=a['things'],say=say(a) if a['sales'] else '',intro=intro(a),tagline=tag(a),sales=a['sales'],total=a['homes'],unitsWord='Units' if a['homesWord']=='units' else 'Homes',built=a['built'],builtAsOf=a['builtAsOf'],
        hand=a['hand'],handfact=handfact(a),price=v,priceText=pt,priceKind=ps,priceNote=priceNote(a) if a['prices'] else '',start=a['start'],few=a['few'],prices=a['prices'],units=[dict(name=u['name'],cat=u['cat'],lvl=u['lvl'],area=u['area'],views=u['views'],feat=u['feat'],price=u['price'],img=f"/{s}/{m['plans'][u['plans'][0]]}") for u in a.get('units') or []],homes=homes,
        plan=a['plan'],planLine=planline(a) if a['plan'] else '',alt=altnote(a),months=months(a) if own else 0,own=a['plan'].index(own) if own else -1,amen=a['amen'],amenShared=a['amenShared'],
        pics=[[f'/{s}/p{i+1:02d}s.webp',f'/{s}/p{i+1:02d}.jpg'] for i in range(len(a['pics']))],note=note,illus=a['illus'],plans=[dict(name=p['name'],sqft=p['sqft'],img=f"/{s}/{m['plans'][p['f']]}") for p in a['plans']],drive=a['drive'],geo=a['geo'],geoOwn=a['geoOwn'],film=f'/{s}/film.mp4' if os.path.exists(d+'film.mp4') else None,reel=f'/{s}/reel.mp4' if os.path.exists(d+'reel.mp4') else None,secs=60,map=[f'/{s}/map.webp',f'/{s}/map-m.webp'],files=files,notes=disclaimer(a))
P=[one(a) for a in A]
x=X['arts']; s=x['slug']; d=R+f'out/{s}/'
for h,c in zip(x['homes'],x.pop('cuts')): h.update(plan=f"/{s}/{h.pop('sheetImg')}.webp",d3=f'/{s}/{c}s.webp',sheet=None)
x['facts']=dict(title=x['title'],place=x['area']+', Dubai',kind=x['kind'],homes=[h['name'] for h in x['homes']],plan=[[s['p'],s['k']] for s in x['plan']],hand=x['hand']['q'],**{'from':[[h['name'],h['price']] for h in x['homes']]},**MSG[s])
x.update(logo=logo('Binghatti')[1],pics=[[f'/{s}/{p}s.webp',f'/{s}/{p}.jpg'] for p in x['pics']],film=f'/{s}/film.mp4',reel=f'/{s}/reel.mp4',secs=60,map=[f'/{s}/map.webp',f'/{s}/map-m.webp'],files=[dict(url=f'/{s}/{f}',name=k,text=t.format(12),size=mb(os.path.getsize(d+f)),thumb=f"/{s}/{th.replace('.jpg','.webp')}") for f,k,t,th in FL if os.path.exists(d+f)])
P=[x]+P   # the Arts District keeps its own pictures, film, brochure and price list
D={p['slug'] for p in P}; assert len(D)==len(P)
for p in P:
    near=[q for q in P if q is not p and (q['area']==p['area'] or (p['dev'] and q['dev']==p['dev']))]; near.sort(key=lambda q:(q['area']!=p['area'],-(q['sales'] or 0))); p['related']=[q['slug'] for q in (near or P)[:3]]
json.dump(P,open(B+'src/data/offplan.json','w'),ensure_ascii=False)
# the pop-up of the main website, with projects of this site
bn=lambda p:[x for x in [p['say'],p['handfact'] and 'Handover: '+p['handfact'],p['planLine'] and p['planLine']+' payment plan',(p['amen'] and 'With '+join([low(y) for _,v in p['amen'] for y in v][:3])) or ''] if x][:4]
pop=[p for p in P if not p['illus']][:8]
json.dump([dict(id=p['slug'],tab='off-plan',eyebrow=f"{p['dev'] or 'Dubai'} · {p['area']}".upper(),title=p['title'],shortTitle=p['name'],developer=p['dev'],community=p['area']+', Dubai',priceGuide=p['priceText'],planHighlight=(p['planLine']+' payment plan') if p['planLine'] else p['handfact'],image=p['pics'][0][0],href=f"/./{p['slug']}/",benefits=bn(p)) for p in pop],open(B+'src/data/promotions.json','w'),ensure_ascii=False)
print(len(P),'projects,',sum(1 for p in P if p['logo']),'with a developer logo,',sum(len(p['homes']) for p in P),'homes'); print(sorted({p['dev'] for p in P if not p['logo']}))
