"""copy/*.txt to copy.json: the words are written by hand, the look is chosen from what each project's own pictures can carry."""
import json,os,glob,zlib,sys,cv2,numpy as np; from look import *
R=os.environ['LAUNCH_DIR'].rstrip('/')+'/'; D=projects(); W={}
for f in sorted(glob.glob(R+'hw/copy/[0-9]*.txt')):
    for l in open(f):
        q=[x.strip() for x in l.rstrip('\n').split('|')]
        if len(q)==1: continue
        assert len(q)==11,(f,len(q),l[:60]); assert int(q[0]) not in W,q[0]; W[int(q[0])]=q[1:]
C={}; use={}; last={}; P=R+'hw/looks.json'; L=json.load(open(P)) if os.path.exists(P) else {}
for i,a in enumerate(D):
    if i not in W: continue
    q=W[i]; s=a['slug']; h=zlib.crc32(s.encode())
    if s not in L:
        outs=[k for k,p in enumerate(a['pics'],1) if not p['in']][:5] or [1]; im=load(a,outs[0]); hsv=cv2.cvtColor(cv2.resize(im,(96,64),interpolation=cv2.INTER_AREA),cv2.COLOR_BGR2HSV).reshape(-1,3).astype(float); w=hsv[:,1]*hsv[:,2]+1; warm=float(w[(hsv[:,0]<26)|(hsv[:,0]>165)].sum()/w.sum()); v=float(hsv[:,2].mean()); sat=float(hsv[:,1].mean()); sk=None
        for k in outs:
            m=sky(load(a,k))
            if m is not None and .14<m.mean()<.72: sk=k; break
        L[s]=dict(warm=warm,v=v,sat=sat,sky=bool(sk),n=len(a['pics']),out=len([1 for p in a['pics'] if not p['in']]))
    k=L[s]; grade='dusk' if k['v']<92 else 'gold' if k['warm']>.55 else 'steel' if k['sat']<52 else 'azure'; hook=q[0]; short=len(hook)<=17 and max(map(len,hook.split()))<=9
    op='mask' if short and h%3 else ('flash','slow')[h//7%2] if k['n']>=7 else 'slow'; cut='split' if k['n']>=7 and h//11%3==0 else 'words'; mood='dark' if grade in('dusk','steel') or op=='flash' or h//13%4==0 else 'open'
    near=min([d['m'] for d in a['drive']]+[99]); can=[x for x,ok in (('rise',k['sky']),('pop',k['sky']),('blades',k['out']>=4),('cutout',len(hook)<=22 and max(map(len,hook.split()))<=9),('number',bool(a['homes']) or near<=12)) if ok] or ['cutout']; key=(a['area'],a['dev']); de=min(can,key=lambda x:(use.get(x,0)+(60 if last.get(a['area'])==x else 0)+(60 if last.get(a['dev'])==x else 0),h>>5&3)); use[de]=use.get(de,0)+1; last[a['area']]=last[a['dev']]=de
    C[s]=dict(hook=hook,lines=q[1:5],words=q[5:9],tag=q[9],grade=grade,mood=mood,open=op,cut=cut,voice='bm_george',design=de)
json.dump(L,open(P,'w')); json.dump(C,open(R+'hw/copy.json','w'),ensure_ascii=False)
from collections import Counter
print(len(C),'of',len(D),[dict(Counter(c[k] for c in C.values())) for k in('grade','mood','open','cut','design')])
T=[(k,x) for c in C.values() for k in('hook','tag') for x in [c[k]]]; dup=[x for x,n in Counter(x for _,x in T).items() if n>1]; dl=[x for x,n in Counter(x for c in C.values() for x in c['lines']).items() if n>1]; print('repeated hooks or taglines',dup,'repeated lines',dl)
print('too long a word',[(s,x) for s,c in C.items() for x in c['words'] if len(x)>13])
