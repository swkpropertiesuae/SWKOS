"""Writes src/shared/uae-catalog/launch-pages.json: what SWK OS needs to know about each project page. Run after data.py."""
import json,os
B=os.environ['SITE_BUILD']+'/'; H=os.path.dirname(os.path.abspath(__file__))+'/'
out=[]
for p in json.load(open(B+'src/data/offplan.json')):
    r=dict(slug=p['slug'],title=p['title'],pics=len(p['pics']),note=p['note'],homes=[[h['k'],h['name']] for h in p['homes'] if h['sheet']],plan=[[s['p'],s['l'],s['k']] for s in p['plan']],built=p['built'])
    if p['hand'] and p['hand']['text']: r['handover']=p['hand']['iso'][:10]; r['advertised']=p['hand']['src']!='register'
    elif p.get('due'): r['due']=p['due']
    if p.get('checked','30/12/2026')!='30/12/2026': r['checked']=p['checked']
    if p['start']: r['start']=p['start']
    if p['geo'] and p['geoOwn']: r['geo']=p['geo']
    if p['reel']: r['reel']=True
    a=[x for _,v in p['amen'] for x in v]
    if a: r['amenities']=a
    r['facts']=p['facts']
    out.append(r)
f=H+'../../../src/shared/uae-catalog/launch-pages.json'
open(f,'w').write('[\n'+',\n'.join(json.dumps(r,ensure_ascii=False,separators=(',',':')) for r in out)+'\n]\n'); print(len(out),'projects',os.path.getsize(f),'bytes')
