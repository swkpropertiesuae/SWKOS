"""map.json and map-north.json: what the night maps show. Run after data.json changes, in $LAUNCH_DIR."""
import json,os,sys
R=os.environ['LAUNCH_DIR']+'/'; sys.path[:0]=[R+'gen',R+'plate']
from base import xy,W,H,PK; import page
N=[('Jumeirah Village Circle',25.060,55.209),('Dubai Silicon Oasis',25.122,55.380),('Mirdif',25.216,55.418),('Meydan',25.156,55.300),('Al Barsha',25.106,55.199),('Jumeirah',25.205,55.240),('Deira',25.268,55.325),('Dubai Sports City',25.039,55.218),('Arabian Ranches',25.052,55.267),('Damac Hills',25.025,55.250),('Dubai South',24.895,55.140),('Jebel Ali',25.000,55.100),('Al Furjan',25.026,55.147),('Town Square',25.010,55.290),('Academic City',25.118,55.415),('International City',25.165,55.408),('Nad Al Sheba',25.145,55.340),('Al Quoz',25.140,55.232),('Dubai Festival City',25.222,55.352),('Al Barari',25.098,55.312),('Palm Jebel Ali',25.005,54.990),('The World Islands',25.225,55.165),('Dubai Maritime City',25.265,55.270),('Dubai Islands',25.300,55.310),('Dubai Investments Park',24.985,55.160),('Sharjah',25.330,55.400),('Damac Lagoons',25.003,55.235),('Port Rashid',25.275,55.280)]
NN=[p for p in N if p[1]>25.2]+[('Ajman',25.405,55.445),('Al Zahia',25.314,55.460),('Muwaileh',25.300,55.470),('Umm Al Quwain',25.545,55.560)]
RD={'E11':'Sheikh Zayed Road','E44':'Al Khail Road','E311':'Sheikh Mohammed Bin Zayed Road','E611':'Emirates Road','E66':'Dubai to Al Ain Road'}
D=json.load(open(R+'gen/data.json'))
for nth,f,pl,src in((False,'map.json',N,'gen/roads.json'),(True,'map-north.json',NN,'gen/north/roads.json')):
    P=[a for a in D if bool(a.get('north'))==nth]; rd={}
    for w in json.load(open(R+src))['elements']:
        r=(w['tags'].get('ref') or '').split(';')[0].replace(' ','')
        if r in RD and not(nth and r in('E11','E44')): rd.setdefault(RD[r],[]).extend([round(v) for v in xy(g['lat'],g['lon'],nth)] for g in w['geometry'][::6])
    json.dump(dict(w=W,h=H,pk=PK,places=[[n,*map(round,xy(a,b,nth))] for n,a,b in pl],dest={n:[round(v) for v in xy(a,b,nth)] for n,a,b in page.LM},roads=rd,P=[dict(slug=a['slug'],title=a['title'],area=a['area'],city=a.get('city','Dubai'),own=a['geoOwn'],pin=[round(v,1) for v in xy(*a['geo'],nth)],drive=a['drive']) for a in P]),open(R+'plate/'+f,'w')); print(f,len(P),{k:len(v) for k,v in rd.items()})
