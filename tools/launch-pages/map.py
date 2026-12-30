"""One brand map of Dubai as SVG paths: sea shape from the coastline, main roads. Data © OpenStreetMap contributors."""
import json,math,numpy as np,cv2
W0,E0,S0,N0=54.93,55.53,24.80,25.34; W=1200; kx=math.cos(math.radians(25.07)); H=round(W*(N0-S0)/((E0-W0)*kx))
def xy(lat,lng): return (lng-W0)/(E0-W0)*W,(N0-lat)/(N0-S0)*H
if __name__=='__main__':
    K=3; im=np.full((H*K,W*K),255,np.uint8); c=json.load(open('gen/coast.json'))['elements']
    for w in c:
        p=np.array([[int(a*K*16) for a in xy(g['lat'],g['lon'])] for g in w['geometry']],np.int32); cv2.polylines(im,[p],False,0,2,cv2.LINE_8,4)
    m=np.zeros((H*K+2,W*K+2),np.uint8); cv2.floodFill(im,m,(20,20),128); sea=(im==128).astype(np.uint8)
    sea=cv2.morphologyEx(sea,cv2.MORPH_CLOSE,np.ones((3,3),np.uint8)); land=1-sea
    land=cv2.morphologyEx(land,cv2.MORPH_OPEN,np.ones((3,3),np.uint8))
    cs,_=cv2.findContours(land,cv2.RETR_CCOMP,cv2.CHAIN_APPROX_SIMPLE); d=[]
    for k in cs:
        if cv2.contourArea(k)<260: continue
        a=cv2.approxPolyDP(k,2.2,True)[:,0]/K; d.append('M'+'L'.join(f'{x:.0f} {y:.0f}' if False else f'{x:.1f} {y:.1f}' for x,y in a)+'Z')
    r=json.load(open('gen/roads.json'))['elements']; R={}
    for w in r:
        ref=(w['tags'].get('ref') or '').split(';')[0].replace(' ','')
        if ref not in('E11','E311','E611','E44','E66','E77','D54'): continue
        q=np.array([xy(g['lat'],g['lon']) for g in w['geometry']],np.float32).reshape(-1,1,2); a=cv2.approxPolyDP(q,1.2,False)[:,0]
        R.setdefault(ref,[]).append('M'+'L'.join(f'{x:.0f} {y:.0f}' for x,y in a))
    out={'w':W,'h':H,'land':''.join(d),'roads':''.join(''.join(v) for v in R.values()),'box':[W0,E0,S0,N0]}
    json.dump(out,open('gen/map.json','w')); print(H,len(out['land']),len(out['roads']),sorted(R),sea.mean())
    f=json.load(open('src/facts2.json')); g=[v['geo'][0] for v in f.values()]; print(min(a for a,_ in g),max(a for a,_ in g),min(b for _,b in g),max(b for _,b in g)); print([(s,v['geo']) for s,v in f.items() if not(S0<v['geo'][0][0]<N0 and W0<v['geo'][0][1]<E0)])
    open('look/map.svg','w').write(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W} {H}"><rect width="100%" height="100%" fill="#BFE4F9"/><path d="{out["land"]}" fill="#fff" fill-rule="evenodd"/><path d="{out["roads"]}" fill="none" stroke="#C9DEEA" stroke-width="2"/>'+''.join(f'<circle cx="{xy(a,b)[0]:.0f}" cy="{xy(a,b)[1]:.0f}" r="4" fill="#0A74B0"/>' for a,b in g)+'</svg>')
