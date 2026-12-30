"""One record per project for the page, film, brochure and deck. Only sourced facts go in."""
import json,re,os,sys,datetime as dt,collections
BAD={'creek-bay':'0d15047c48848ef1','golf-trails':'1e7f0eb62e10d8df'}  # a stock photo (Creek Bay) and an Arancia Yards picture filed under Golf Trails
R=__import__('os').environ['LAUNCH_DIR']+'/'; sys.path[:0]=[R+'src',R+'gen']; os.chdir(R+'src')
import order; from map import xy
T=json.load(open(R+'gen/trending.json')); F=json.load(open('facts2.json')); PL=json.load(open('plans.json')); D={d['code']:d for d in json.load(open(R+'gen/devs.json'))}
CHECKED='30/12/2026'; TO='28/12/2026'; TODAY=dt.date(2026,12,30)
TH={'Water':['Swimming pool','Infinity pool','Lap pool','Kids’ pool','Lazy river','Lagoon','Beach access','Jacuzzi','Wave pool','Aqua gym','Water park'],
'Wellness':['Gym','Outdoor gym','Yoga area','Spa','Sauna','Steam room','Meditation garden','Cold plunge'],
'Sport':['Padel court','Tennis court','Basketball court','Football pitch','Cricket pitch','Table tennis','Jogging track','Cycling track','Climbing wall','Skate park','Golf','Games room'],
'Family':['Children’s play area','Daycare or nursery','Parks and gardens','Pet park'],
'Social':['Clubhouse','Rooftop terrace','BBQ area','Cinema','Party hall','Residents’ lounge','Library','Co-working space','Restaurants and cafés','Shops'],
'Service':['24-hour security','Concierge','Covered parking','Valet parking','Smart home system','Electric car charging']}
VEN=['Lagoon','Beach access','Swimming pool','Gym','Children’s play area','Parks and gardens','Cycling track','Jogging track','Shops','Restaurants and cafés']; MIL=['Swimming pool','Gym','Children’s play area','Parks and gardens','Cinema','Shops','Restaurants and cafés']
MORE={'imtiaz-symphony-tower':['Swimming pool','Gym','Yoga area','Parks and gardens','Children’s play area','24-hour security','Concierge'],'nuve-by-zoya':['Infinity pool','Jacuzzi','Gym','BBQ area','Parks and gardens','Children’s play area','Restaurants and cafés'],'bararigate-by-ade':['Gym','Swimming pool','Children’s play area','Games room','Padel court'],
'binghatti-flare-02':['Swimming pool','Gym','Padel court','Beach access','Parks and gardens'],'south-lofts-by-premier-choice':['Infinity pool','Rooftop terrace','Gym','Outdoor gym','Yoga area','Smart home system','Children’s play area','24-hour security','BBQ area'],'damac-city-2':['Swimming pool','24-hour security','Children’s play area'],
'tilal-binghatti':['Swimming pool','Beach access','Lagoon','Jogging track','Cycling track'],'the-pulse-c':['Infinity pool','Gym','Spa','Residents’ lounge','Co-working space','Smart home system','Electric car charging','Concierge','Valet parking'],
'azizi-venice-14':VEN,'azizi-venice-15':VEN,'azizi-milan-20':MIL,'azizi-milan-9':MIL,'damac-islands-2-tahiti-1':['Lagoon','Beach access','Swimming pool','Parks and gardens','Children’s play area','Clubhouse']}
SHARED={s:'Shared by the whole community' for s in('azizi-venice-14','azizi-venice-15','azizi-milan-20','azizi-milan-9','damac-islands-2-tahiti-1')}
Q=lambda iso:f'Q{(int(iso[5:7])+2)//3} {iso[:4]}'
MON='January February March April May June July August September October November December'.split()
def advertised(ho):
    c=collections.Counter()
    for v in ho.values():
        m=re.search(r'Q([1-4])\D*(20\d\d)',v or '') or None
        if m and (int(m[2]),int(m[1]))>(2026,4): c[(int(m[2]),int(m[1]))]+=1
    return c.most_common(1)[0][0] if c else None
def frm(t,f):
    L=sorted(v for v in f.get('from',[]) if v); base=min((p['price'] for p in t['solid']),default=None)
    ok=[v for i,v in enumerate(L) if any(abs(v-w)<=.05*v for j,w in enumerate(L) if j!=i) and (base is None or .7*base<=v<=1.1*base)]
    return min(ok) if ok else None
def plans(s):
    out=[]
    for p in PL.get(s,[]):
        n=p['u'].split('/')[-1].lower().replace('_',' ').replace('-',' '); m=re.search(r'(\d{3,5}) ?sqft',n)
        if not m: continue
        h=n[:m.start()]; b=re.search(r'(\d) ?(?:br|b|bed(?:room)?s?|bhk)\b',h); ex=[w for w in('flex','duplex','triplex','penthouse','townhouse','villa','loft','premium') if re.search(rf'\b{w}',h)]
        nm=('Studio' if 'studio' in h else f"{b[1]} bedroom{'' if b[1]=='1' else 's'}" if b else '')
        if b and any(w in ex for w in('penthouse','townhouse','villa')): nm=f'{b[1]}-bedroom'
        nm=' '.join([nm]+ex).strip(); nm=nm[:1].upper()+nm[1:]
        if nm: out.append({'f':R+'src/'+p['f'],'name':nm,'sqft':int(m[1]),'w':p['w'],'h':p['h']})
    seen=set(); return [p for p in sorted(out,key=lambda p:p['sqft']) if not((p['name'],p['sqft']) in seen or seen.add((p['name'],p['sqft'])))][:8]
O=order.load(); O['damac-islands-2-barbados-1']['out'].insert(0,O['damac-islands-2-barbados-1']['out'].pop(1))
for s,i in(('damac-islands-2-barbados-2',2),('damac-islands-2-maui',2),('damac-islands-2-tahiti-2',1),('damac-islands-2-antigua-1',2),('damac-islands-2-bahamas-1',1)): O[s]['out'].insert(0,O[s]['out'].pop(i))
O['hayat-1']['out'].pop(0)
def rec(t):
    s=t['slug']; f=F[s]; dev=t['developer']; kind=t['type']; homes='units' if kind=='Office' else 'homes'
    things={'Apartment':'Apartments','Villa':'Villas and townhouses','Office':'Offices'}[kind]
    hand=None
    if t['handoverText']: h=t['handover']; hand={'iso':h,'q':Q(h),'text':f'{MON[int(h[5:7])-1]} {h[:4]}','src':'register'}
    else:
        a=advertised(f.get('ho',{}))
        if a: hand={'iso':f'{a[0]}-{a[1]*3:02d}-28','q':f'Q{a[1]} {a[0]}','text':f'Q{a[1]} {a[0]}','src':'advertised'}
    plan=f.get('plan'); src=f.get('planSrc')
    if s=='the-pulse-c': plan,src=[['On booking',20],['During construction',40],['On handover',40]],'Binghatti launch papers for The Arts District, the community this tower is in'
    if s=='shahrukhz-residences-by-danube': src='the Danube price list'
    steps=[]
    if plan:
        tot=sum(p for _,p in plan); assert abs(tot-100)<.6,(s,plan)
        book=any('ooking' in l for l,_ in plan)
        for l,p in plan:
            k='book' if l=='On booking' else 'hand' if l=='On handover' else 'after' if l=='After handover' else 'mid'
            if l=='During construction' and not book: l='Before handover'
            steps.append({'l':l,'p':int(p) if float(p).is_integer() else p,'k':k})
    am=list(dict.fromkeys(f.get('amen',[])+MORE.get(s,[]))); th=[[k,[a for a in v if a in am]] for k,v in TH.items()]; th=[x for x in th if x[1]]
    im=O[s]; P=[{'f':(p['f'] if p['f'].startswith('/') else R+'src/'+p['f']),'in':k=='in'} for k in('out','in') for p in im[k]]
    out=[p for p in P if not p['in']]; inn=[p for p in P if p['in']]; mix=out[:3]
    a,b=out[3:],list(inn)                       # after three outside views, alternate outside and inside
    while (a or b) and len(mix)<14:
        if b: mix.append(b.pop(0))
        if a and len(mix)<14: mix.append(a.pop(0))
    drv=sorted([{'n':n,'m':m,'k':k} for n,m,k in f['drive']],key=lambda x:x['m']); x,y=xy(*f['geo'][0])
    own=[p for p in drv if p['n']!=t['area'] and p['k']>2 and not(p['n']=='Palm Jumeirah' and 'Palm' in t['area'])]
    r=dict(slug=s,name=t['name'],title=t['title'],dev=dev,area=t['area'],kind=kind,things=things,homesWord=homes,sales=t['sales'],homes=t['homes'],built=t['built'],builtAsOf='/'.join(reversed(t['builtAsOf'].split('-'))) if t.get('builtAsOf') else None,first=t['firstSale'],hand=hand,late=bool(t['handover'] and not t['handoverText']),
      prices=[{k:p[k] for k in('unit','price','psf','sqft','sales')} for p in t['solid']],few=[p['unit'] for p in t['prices'] if p['sales']<10],start=frm(t,f),plan=steps,planSrc=src,planAlt=f.get('planAlt') or [],amen=th,amenShared=SHARED.get(s),
      pics=[p for p in mix if BAD.get(s,'?') not in p['f'].rsplit('/',1)[1]],illus=im.get('illus',False),family=im.get('family'),plans=plans(s),geo=f['geo'][0],geoOwn=f['geo'][1]=='own',pin=[round(x,1),round(y,1)],drive=own,regSrc=[t['src'],t['reg']])
    return r
def units():
    js=open(R+'ref/script.js').read(); out=[]
    for m in re.finditer(r'\{ id: "([^"]+)",\s*name: "([^"]+)",\s*cat: "([^"]+)",\s*views: \[([^\]]*)\],\s*(?:lvl: "([^"]+)",)?\s*area: \[(\d+), (\d+)\],\s*start: ([\d.]+),\s*avg: ([\d.]+),.*?feat: \[(.*?)\],\s*plans: \[(.*?)\]',js):
        out.append(dict(name=m[2].replace('BHK','bedroom'),cat=m[3],views=re.findall(r'"([^"]+)"',m[4]),lvl=(m[5] or '').replace('-',' to '),area=[int(m[6]),int(m[7])],price=round(float(m[8])*1e6),feat=[x.replace('BHK','bedroom') for x in re.findall(r'"([^"]+)"',m[10])],plans=[R+f'ref/plans/plan-{p}.jpg' for p in re.findall(r'P\("([^"]+)"\)',m[11])]))
    return out
def build():
    A=[rec(t) for t in T]; B={a['slug']:a for a in A}
    u=units(); assert len(u)==19,len(u); B['shahrukhz-residences-by-danube']['units']=u; B['shahrukhz-residences-by-danube']['start']=min(x['price'] for x in u)
    L='/home/user/SWKOS/public/media/launches/the-arts-district-by-binghatti-%d.webp'
    B['the-pulse-c']['plans']=[{'f':L%9,'name':'Studio','sqft':None},{'f':L%10,'name':'1 bedroom','sqft':None},{'f':L%11,'name':'2 bedrooms','sqft':None}]
    json.dump(A,open(R+'gen/data.json','w'),ensure_ascii=False); return A
if __name__=='__main__':
    A=build(); C=collections.Counter
    print(len(A),'plan',sum(bool(a['plan']) for a in A),'start',sum(bool(a['start']) for a in A),'hand',C((a['hand'] or {}).get('src') for a in A),'plans',sum(bool(a['plans']) for a in A))
    print('no handover',[a['slug'] for a in A if not a['hand']]); print('no amen',[a['slug'] for a in A if not a['amen']]); print('few amen',[a['slug'] for a in A if 0<sum(len(x[1]) for x in a['amen'])<4])
    print('no price',[(a['slug'],a['start'],a['few']) for a in A if not a['prices']]); print(C(len(a['pics']) for a in A)); print({a['slug']:[(p['name'],p['sqft']) for p in a['plans']] for a in A if a['plans']})
    b=[a for a in A if a['slug']=='creek-bay'][0]; print(json.dumps({k:v for k,v in b.items() if k not in('pics',)})[:2500])
