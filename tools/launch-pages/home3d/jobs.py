"""Which homes to draw for each project: the unit types on the register, at their typical registered size."""
import json,math,collections
D=json.load(open(__import__('os').environ['LAUNCH_DIR']+'/gen/data.json'))
K={'Studio':'studio','1 bedroom':'1','2 bedrooms':'2','3 bedrooms':'3','4 bedrooms':'4','Villa or townhouse':'house'}
bucket=lambda q: round(1.13**round(math.log(q)/math.log(1.13)))
def homes(a):
    """[(unit, layout, bucket or 0, sqft, price)]"""
    if a['kind']=='Office': return [('Office','office',0,next((p['sqft'] for p in a['prices'] if p.get('sqft')),None),None)]
    out=[]; seen=set()
    for p in a['prices']:
        k='house' if a['kind']=='Villa' and p['unit'] not in ('Studio','1 bedroom') else K.get(p['unit'])
        if k and k not in seen: seen.add(k); out.append((p['unit'],k,bucket(p['sqft']) if p.get('sqft') else 0,p.get('sqft'),p['price']))
    for u in a.get('few') or []:
        k='house' if a['kind']=='Villa' and u not in ('Studio','1 bedroom') else K.get(u)
        if k and k not in seen and len(out)<4: seen.add(k); q=(a.get('sizes') or {}).get(u); out.append((u,k,bucket(q) if q else 0,q,None))
    if not out: out=[('Villa or townhouse','house',0,None,None)] if a['kind']=='Villa' else [('1 bedroom','1',0,None,None),('2 bedrooms','2',0,None,None)]
    return out
if __name__=='__main__':
    J=collections.Counter((k,b) for a in D for _,k,b,_,_ in homes(a)); print(len(J),sum(J.values())); print(sorted(J.items()))
    import layouts
    # the smallest and largest scales are limited, so sizes outside the limits share a picture
    U={}
    for (k,b) in J: U.setdefault((k,round(layouts.scaled(k,b or None)['s'],2)),[]).append(b)
    print(len(U)); json.dump([[k,s,sorted(b)] for (k,s),b in sorted(U.items())],open('jobs.json','w'))
