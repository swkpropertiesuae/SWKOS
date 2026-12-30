"""homes.json: for each project the homes to show, with the picture that matches the registered size."""
import json,sys; sys.path.insert(0,__import__('os').environ['LAUNCH_DIR']+'/home3d'); import jobs
F={(k,b):f'{k}-{bs[0]}' for k,s,bs in json.load(open(__import__('os').environ['LAUNCH_DIR']+'/home3d/jobs.json')) for b in bs}
N={'studio':'Studio','1':'1 bedroom','2':'2 bedrooms','3':'3 bedrooms','4':'4 bedrooms','house':'Villa or townhouse','office':'Office'}
out={}
for a in jobs.D:
    out[a['slug']]=[dict(k='home' if k=='house' else k,name=u,img=F[(k,b)],sqft=q,price=p,sales=next((x['sales'] for x in a['prices'] if x['unit']==u),None)) for u,k,b,q,p in jobs.homes(a)]
json.dump(out,open('homes.json','w')); print(len(out),sum(map(len,out.values()))); print(out['azizi-venice-14'],out['damac-lagoons-valencia'])
