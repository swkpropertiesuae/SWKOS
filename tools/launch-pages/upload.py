"""Sends out/ to Cloudflare Pages the way wrangler does; writes gen/manifest.json for the deployment call. JWT comes from the pages upload-token endpoint."""
import base64,json,os,sys,mimetypes,time,threading,urllib.request,urllib.error
from concurrent.futures import ThreadPoolExecutor as T
from blake3 import blake3
R=__import__('os').environ['LAUNCH_DIR']+'/'; O=R+'pub/'; SKIPF={'brochure.html','plan.html','n.json'}; API='https://api.cloudflare.com/client/v4/pages/assets/'
mimetypes.add_type('image/webp','.webp'); mimetypes.add_type('font/woff2','.woff2'); mimetypes.add_type('application/vnd.openxmlformats-officedocument.presentationml.presentation','.pptx'); mimetypes.add_type('text/javascript','.js')
def call(p,b,n=5):
    for k in range(n):
        try:
            q=urllib.request.Request(API+p,json.dumps(b).encode(),{'Content-Type':'application/json','Authorization':'Bearer '+open(R+'gen/jwt').read().strip()}); return json.load(urllib.request.urlopen(q,timeout=300))
        except urllib.error.HTTPError as x:
            m=x.read()[:200]; 
            if x.code in(401,403): sys.exit(f'token: {x.code} {m}')
            print('retry',x.code,m,flush=True)
        except Exception as x: print('retry',x,flush=True)
        time.sleep(3*2**k)
    sys.exit('gave up on '+p)
C=R+'gen/hash.json'; cache=json.load(open(C)) if os.path.exists(C) else {}
def h(f):
    st=os.stat(f); k=f'{f}|{st.st_size}|{st.st_mtime_ns}'
    if k not in cache: b=open(f,'rb').read(); cache[k]=blake3(base64.b64encode(b)+os.path.splitext(f)[1][1:].encode()).hexdigest()[:32]
    return cache[k]
F=[os.path.join(d,f) for d,_,fs in os.walk(O) for f in fs if f not in SKIPF]
with T(4) as t: H=dict(zip(F,t.map(h,F)))
json.dump(cache,open(C,'w')); M={'/'+f[len(O):]:v for f,v in H.items()}; json.dump(M,open(R+'gen/manifest.json','w')); by={v:f for f,v in H.items()}
print('files',len(M),'GB',round(sum(map(os.path.getsize,F))/1e9,2),'largest MB',round(max(map(os.path.getsize,F))/1e6,1),flush=True)
if '--hash' in sys.argv: sys.exit()
miss=[]; K=list(by)
for i in range(0,len(K),5000): miss+=call('check-missing',{'hashes':K[i:i+5000]})['result']
print('to send',len(miss),flush=True); miss.sort(key=lambda k:-os.path.getsize(by[k])); B=[]
for k in miss:
    z=os.path.getsize(by[k]); b=next((b for b in B[-12:] if b[0]+z<=24e6 and len(b[1])<400),None)
    if b is None: b=[0,[]]; B.append(b)
    b[0]+=z; b[1].append(k)
t0=time.time(); done=[0,0]; lock=threading.Lock()
def send(b):
    call('upload',[{'key':k,'value':base64.b64encode(open(by[k],'rb').read()).decode(),'metadata':{'contentType':mimetypes.guess_type(by[k])[0] or 'application/octet-stream'},'base64':True} for k in b[1]])
    with lock:
        done[0]+=1; done[1]+=b[0]
        if done[0]%10==0 or done[0]==len(B): print(f'{done[0]}/{len(B)} {done[1]/1e6:.0f} MB {time.time()-t0:.0f}s',flush=True)
with T(4) as t: list(t.map(send,B))
for i in range(0,len(K),5000): call('upsert-hashes',{'hashes':K[i:i+5000]})
print('UPLOAD-DONE',flush=True)
b=open(R+'gen/manifest.json','rb').read(); k=blake3(base64.b64encode(b)+b'json').hexdigest()[:32]
call('upload',[{'key':k,'value':base64.b64encode(b).decode(),'metadata':{'contentType':'application/json'},'base64':True}]); call('upsert-hashes',{'hashes':[k]}); print('list',k,len(M))
