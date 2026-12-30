import json
D=json.load(open(__import__('os').environ['LAUNCH_DIR']+'/gen/data.json')); H=json.load(open('homes.json')); TO='28/12/2026'; out=[]
for a in D:
    for h in H[a['slug']]:
        f=[]
        if h['sqft']: f.append(('Typical size',f"{h['sqft']:,} sq ft"))
        if h['price']: f.append(('Registered price',f"AED {h['price']:,}"))
        p=a['plan']; g=lambda k: sum(x['p'] for x in p if x['k']==k)
        if p: f.append(('Payment plan',(f"{g('book'):g}% on booking, " if g('book') else '')+f"{g('hand')+g('after'):g}% {'at' if not g('after') else 'at and after'} handover" if g('hand') else 'Ask for the plan'))
        if a['hand']: f.append(('Handover',a['hand']['text']))
        if len(f)<3: f.append(('Area',a['area']))
        if len(f)<3: f.append(('Developer',a['dev']))
        o=h['k']=='office'; n=f"Typical {'office' if o else 'home'} layout drawn by SWK Properties at "+('the size' if h['sqft'] else 'a common size')+(" sold here" if h['sqft'] else '')+", not the developer's plan. Finishes and furniture are illustrations."
        if h['price']: n+=f" Size and price are the middle of registered sales in the 12 months to {TO}, Dubai Land Department open data. A guide, not an offer."
        elif h['sqft']: n+=f" Size is the middle of registered sales in the 12 months to {TO}, Dubai Land Department open data."
        out.append(dict(slug=a['slug'],k=h['k'],img=h['img'],h=h['k']+' bedroom home' if h['k'] in '1234' else h['name'],p=f"{a['title']}, {a['area']}",f=f,n=n))
json.dump(out,open('sheet.json','w')); print(len(out),max(len(x['f']) for x in out),min(len(x['f']) for x in out))
