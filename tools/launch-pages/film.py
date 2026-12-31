"""Film (1280x720) and reel (720x1280) for one project, drawn frame by frame: slow camera moves, sky-blue panels, the payment tower."""
import json,os,sys,subprocess,math,time,zlib
import numpy as np,cv2
from PIL import Image,ImageDraw,ImageFont
cv2.setNumThreads(1)
R=__import__('os').environ['LAUNCH_DIR']+'/'; FPS=25; sys.path.insert(0,R+'gen')
from words import ck,city,isreg,done,off
SKY,DEEP,INK,MUTED,MIST,NAVY,WARM,WHITE=[tuple(int(h[i:i+2],16) for i in(0,2,4)) for h in('BFE4F9','0A74B0','0E2738','3F586A','EDF7FD','2F5F8F','FFD48A','FFFFFF')]
_f={}
def font(kind,size):
    k=(kind,size)
    if k not in _f:
        if kind=='serif': f=ImageFont.truetype(R+'gen/fonts/marcellus.ttf',size)
        else: f=ImageFont.truetype(R+'gen/fonts/manrope-var.ttf',size); f.set_variation_by_axes([{'text':500,'bold':700}[kind]])
        _f[k]=f
    return _f[k]
def wrap(t,f,w):
    out=[];cur=''
    for x in t.split():
        n=(cur+' '+x).strip()
        if f.getlength(n)<=w or not cur: cur=n
        else: out.append(cur);cur=x
    return out+[cur] if cur else out
def fit(t,kind,size,w,lines):
    while size>16:
        f=font(kind,size); L=wrap(t,f,w)
        if len(L)<=lines and all(f.getlength(x)<=w for x in L): return f,L,size
        size-=2
    return font(kind,size),wrap(t,font(kind,size),w),size
class Layer:
    """a drawing with see-through parts, placed at x,y"""
    def __init__(s,w,h,bg=None): s.im=Image.new('RGBA',(int(w),int(h)),(bg+(255,)) if bg else (0,0,0,0)); s.d=ImageDraw.Draw(s.im)
    def text(s,x,y,L,f,c=INK,lh=1.18,anchor='la'):
        if isinstance(L,str): L=[L]
        step=round(f.size*lh)
        for l in L: s.d.text((x,y),l,font=f,fill=c+(255,),anchor=anchor); y+=step
        return y
    def pic(s,im,x,y): s.im.alpha_composite(im,(int(x),int(y)))
    def done(s): a=np.asarray(s.im).astype(np.float32); s.a=a[...,3:]/255; s.c=a[...,:3]*s.a; s.solid=bool((a[...,3]>254).all()); s.u=a[...,:3].astype(np.uint8); return s
def put(F,L,x,y,o=1.0):
    x,y=int(round(x)),int(round(y)); h,w=L.a.shape[:2]; H,W=F.shape[:2]; x0,y0,x1,y1=max(x,0),max(y,0),min(x+w,W),min(y+h,H)
    if x1<=x0 or y1<=y0 or o<=0: return
    if L.solid and o>=1: F[y0:y1,x0:x1]=L.u[y0-y:y1-y,x0-x:x1-x]; return
    r=F[y0:y1,x0:x1]; a=L.a[y0-y:y1-y,x0-x:x1-x]; c=L.c[y0-y:y1-y,x0-x:x1-x]; r[:]=(r*(1-a*o)+c*o).astype(np.uint8)
ease=lambda t:0 if t<=0 else 1 if t>=1 else 1-(1-t)**3
io=lambda t:0 if t<=0 else 1 if t>=1 else t*t*(3-2*t)
class Shot:
    """a picture with a slow camera move that fills a box"""
    def __init__(s,path,w,h,mode):
        im=cv2.imread(path); k=max(w/im.shape[1],h/im.shape[0])*1.16; s.im=cv2.resize(im,None,fx=k,fy=k,interpolation=cv2.INTER_AREA if k<1 else cv2.INTER_CUBIC)[...,::-1].copy(); s.w,s.h,s.m=w,h,mode
    def at(s,t):
        H,W=s.im.shape[:2]; m=s.m; z=(1.16-.13*t) if m%2==0 else (1.03+.13*t); vw,vh=s.w*z/1.0,s.h*z; q=min(W/vw,H/vh,1); vw*=q; vh*=q
        dx,dy={0:(0,-.12),1:(.35,0),2:(-.35,0),3:(0,.12)}[m%4]; cx=W/2+(W-vw)/2*dx*(2*t-1); cy=H/2+(H-vh)/2*dy*(2*t-1)
        M=np.array([[vw/s.w,0,cx-vw/2],[0,vh/s.h,cy-vh/2]],np.float32)
        return cv2.warpAffine(s.im,M,(s.w,s.h),flags=cv2.INTER_LINEAR|cv2.WARP_INVERSE_MAP,borderMode=cv2.BORDER_REPLICATE)
def aed(n): return f'AED {n:,.0f}'
def pct(p): return f'{p:g}%'
def cells(villa,x,y,w,h):
    """100 windows, one for each 1% of the price, from the ground up"""
    out=[]
    if villa:
        cw=w/5; ch=h/2
        for r in range(2):
            for c in range(5):
                bx,by=x+c*cw,y+(1-r)*ch
                for i in range(10): out.append((bx+cw*.12+(i%5)*cw*.155,by+ch*(.70 if i<5 else .42),cw*.11,ch*.19))
        return out
    fw,fh=w/5,h/20
    for i in range(100): out.append((x+(i%5)*fw+fw*.16,y+h-(i//5+1)*fh+fh*.2,fw*.68,fh*.6))
    return out
def tower(villa,w,h):
    L=Layer(w,h); d=L.d
    if villa:
        cw=w/5; ch=h/2
        for r in range(2):
            for c in range(5): d.rectangle((c*cw+cw*.05,r*ch+ch*.32,c*cw+cw*.95,r*ch+ch*.96),fill=WHITE+(255,),outline=(168,200,220,255),width=2); d.rectangle((c*cw+cw*.02,r*ch+ch*.27,c*cw+cw*.98,r*ch+ch*.32),fill=NAVY+(255,))
    else:
        d.rectangle((0,h*.035,w-1,h),fill=WHITE+(255,),outline=(168,200,220,255),width=2); d.rectangle((-2,h*.02,w+2,h*.035),fill=NAVY+(255,)); d.rectangle((w*.46,0,w*.54,h*.02),fill=NAVY+(255,))
    return L.done()
def logo(h,name='swk-logo-horizontal-charcoal'):
    im=Image.open(R+f'gen/{name}.png').convert('RGBA'); return im.resize((round(im.width*h/im.height),h),Image.LANCZOS)
def rows(a):
    if a.get('units'):
        best={}
        for u in a['units']:
            k={'studio':'Studio','1':'1 bedroom','2':'2 bedrooms','3':'3 bedrooms','ph':'Penthouse'}[u['cat']]; best[k]=min(best.get(k,9e9),u['price'])
        return 'Start prices on the price list',[(k,aed(v)) for k,v in best.items()][:5]
    if a['prices']: return 'Typical registered prices' if isreg(a) else 'Advertised start prices',[(p['unit'],aed(p['price'])) for p in a['prices']][:5]
    if a['start']: return 'Advertised start price',[('From',aed(a['start']))]
    return '',[]
def make(a,tall,out):
    W,H=(720,1280) if tall else (1280,720); s=a['slug']; d=R+f'out/{s}/'; pics=[d+f'p{i:02d}.jpg' for i in range(1,len(a['pics'])+1)]; ins=[p for p,q in zip(pics,a['pics']) if q['in']]; outs=[p for p,q in zip(pics,a['pics']) if not q['in']]
    pick=lambda L,i,alt: L[i] if i<len(L) else alt[i%len(alt)]
    villa=a['kind']=='Villa'; m=56 if tall else 64; seed=zlib.crc32(s.encode())
    lg=logo(46 if tall else 44); tab=Layer(lg.width+44,lg.height+34,WHITE); tab.pic(lg,22,17); tab.done()
    # 1 opening
    pw=W-(0 if tall else 0) if tall else 640; f,L,z=fit(a['name'],'serif',84 if tall else 74,(W-2*m) if tall else pw-2*56,3); f2=font('text',28 if tall else 25); f3=font('bold',28 if tall else 25)
    by=wrap(f"{a['things']} by {a['dev']}" if a['dev'] else a['things'],f2,(W-2*m) if tall else pw-112); hh=52+len(L)*round(z*1.08)+22+len(by)*36+40+44; P1=Layer(pw,hh,SKY); y=P1.text(m if tall else 56,44,L,f,INK,1.08); y=P1.text(m if tall else 56,y+16,by,f2,INK,1.35); P1.text(m if tall else 56,y+4,a['area']+', '+city(a),f3,INK); P1.done()
    # captions
    def cap(big,small,w=None):
        fb,Lb,zb=fit(big,'serif',58 if tall else 50,W-2*m-60 if tall else 620,2); fs=font('text',27 if tall else 24); Ls=wrap(small,fs,W-2*m-60 if tall else 620) if small else []
        ww=max([fb.getlength(x) for x in Lb]+[fs.getlength(x) for x in Ls])+76; h=34+len(Lb)*round(zb*1.12)+(12+len(Ls)*34 if Ls else 0)+30; C=Layer(ww,h,SKY); yy=C.text(38,28,Lb,fb,INK,1.12)
        if Ls: C.text(38,yy+8,Ls,fs,INK,1.3)
        return C.done()
    near=a['drive'][:2]
    sh=lambda n:n.replace(' and Dubai Mall','').replace('Dubai International Airport','Dubai airport').replace('Al Maktoum International Airport','Al Maktoum airport').replace('Sharjah International Airport','Sharjah airport')
    C2=cap(a['area'],', '.join(f"{x['m']} minutes to {sh(x['n'])}" for x in near)+', by road' if near else city(a))
    C3=cap(f"{a['sales']:,} {off(a)}sales",'registered here in 12 months, Dubai Land Department data') if a['sales'] else cap(f"{a['homes']:,} homes",'in the whole project') if a['homes'] else cap(a['things'],f"in {a['area']}, {city(a)}")
    th=[x for _,v in a['amen'] for x in v]; pr=['Lagoon','Beach access','Infinity pool','Swimming pool','Padel court','Spa','Rooftop terrace','Cinema','Gym','Golf','Clubhouse','Parks and gardens','Children’s play area','Co-working space','24-hour security']; am=[x for x in pr if x in th][:4]
    h=a['hand']; C6=cap(('Completed in ' if done(a) and h['text'] else 'Ready to move in' if done(a) else 'Planned handover ' if h else '')+(h['text'] if h else 'Handover advertised for '+a['due'] if a.get('due') else 'Life here'),', '.join([am[0]]+[x[0].lower()+x[1:] for x in am[1:]]) if am else '')
    # 4 prices
    ttl,Rw=rows(a); half=W if tall else 600; ph=H if not tall else 560+(80 if len(Rw)>4 else 0)
    P4=Layer(half,ph,SKY); ft,Lt,zt=fit(ttl or 'Ask for the price list','serif',50 if tall else 44,half-2*m,2); ry=P4.text(m,56 if tall else 100,Lt,ft,INK,1.1)+26
    foot='Middle of registered sales, 12 months to 28/12/2026. Not an offer.' if isreg(a) else f'Checked {ck(a)}. Prices can change.'; fo=font('text',19 if tall else 17); P4.text(m,ph-(58 if tall else 74),wrap(foot,fo,half-2*m),fo,INK,1.3); P4.done()
    q=2 if any(font('text',30).getlength(u)+font('serif',40).getlength(v)>half-2*m-24 for u,v in Rw) and not tall else 0; RL=[]; fr=font('text',(30 if tall else 27)-q*3); fv=font('serif',(40 if tall else 36)-q*4)
    for u,v in Rw:
        r=Layer(half-2*m,60); r.d.line((0,58,half,58),fill=NAVY+(110,),width=1); r.text(0,16,u,fr,INK); r.d.text((half-2*m,8),v,font=fv,fill=INK+(255,),anchor='ra'); RL.append(r.done())
    # 5 payment plan
    tw,thh=(190,470) if tall else (190,520)
    if villa: tw,thh=(560,300) if tall else (520,300)
    tx,ty=((W-tw)//2,150 if not villa else 210) if tall else (150 if not villa else 70,H-thh-(60 if not villa else 160)); T=tower(villa,tw,thh); wn=cells(villa,tx,ty+(0 if villa else thh*.045),tw,thh*(1 if villa else .945))
    st=a['plan']; big=Layer(W,H,MIST); g=ty+thh; big.d.rectangle((0,g,W,H),fill=SKY+(255,)); f5=font('serif',52 if tall else 48); sx=m if tall else 700
    if not tall: big.text(sx,92,'Payment plan',f5,INK)
    else: big.text(m,H-1280+150-26 if False else g+34,'Payment plan',f5,INK)
    fz=font('text',18 if tall else 17); note=f'Advertised plan, checked {ck(a)}. Confirm before you book.'; big.text(sx,H-52,note,fz,INK); big.done()
    SL=[]; n=len(st); size=(64 if n<=3 else 48) if not tall else (60 if n<=3 else 44)
    for q in st:
        r=Layer(W-sx-40,size+22); fp=font('serif',size); x=fp.getlength(pct(q['p']))+20; w=q['l'][0].lower()+q['l'][1:]; z=28 if tall else 27
        while font('text',z).getlength(w)>W-sx-40-x: z-=1
        r.text(0,2,pct(q['p']),fp,INK); r.text(x,size*.42,w,font('text',z),INK); SL.append(r.done())
    # 7 end card: the cover picture beside the contact panel
    EW,EH,EX,EY=(W,H-460,0,460) if tall else (700,H,W-700,0); E=Layer(EW,EH,SKY); lb=logo(84 if tall else 80); yy=64 if tall else 84; E.pic(lb,m-10,yy); yy+=lb.height+(52 if tall else 50)
    fn,Ln,zn=fit(a['name'],'serif',58 if tall else 50,EW-2*m,2); yy=E.text(m,yy,Ln,fn,INK,1.1)+10
    yy=E.text(m,yy,wrap('Ask for today’s price list and payment plan',font('text',28 if tall else 25),EW-2*m),font('text',28 if tall else 25),INK,1.35)+(44 if tall else 40)
    yy=E.text(m,yy,'Shabib Siraj',font('serif',44 if tall else 40),INK,1.25); E.text(m-3,yy,'055 155 4680',font('serif',84 if tall else 76),INK)
    fe=font('text',19 if tall else 17); ln=wrap(('The picture is an illustration, not the project. ' if a['illus'] else 'Pictures are the developer’s images. ')+'SWK Properties LLC, RERA ORN 51517, info@swkpropertiesuae.com',fe,EW-2*m); E.text(m,EH-36-len(ln)*26,ln,fe,INK,1.35); E.done()
    # shots
    def busy(p):
        im=cv2.imread(p,0); h_,w_=im.shape; k=min(1,h_*W/H/w_); c=im[:int(h_*.8),int(w_*(1-k)/2):int(w_*(1+k)/2)]; return float(np.abs(np.diff(cv2.resize(c,(180,320)).astype(int),axis=0)).mean())
    cov=pics[0]
    if tall:
        b=[(busy(p),p) for p in outs[:5]]; top=max(b); cov=pics[0] if busy(pics[0])>.55*top[0] else top[1]
    S1=Shot(cov,W,H,0); S2=Shot(pick(outs,1,outs),W,H,1); S3=Shot(pick(ins,0,outs[2:] or outs),W,H,2); S4=Shot(pick(ins,1,outs[3:] or outs),W if tall else W-half,H-ph if tall else H,3); S6=Shot(pick(outs,2,outs),W,H,1); S7=Shot(cov,W if tall else W-690,H if not tall else 480,2)
    dur=[4.2,3.1,3.2,4.0,4.6 if st else 0,3.2,3.7]
    if not Rw: dur[3]=0
    def sc(i,t,F):
        k=t/ (dur[i]+.55)
        if i==0: F[:]=S1.at(k); e=ease((t-.35)/.8); put(F,P1,-(1-e)*P1.a.shape[1],H-P1.a.shape[0] if tall else H-P1.a.shape[0]-0)
        elif i==1: F[:]=S2.at(k); put(F,C2,-(1-ease((t-.5)/.7))*C2.a.shape[1],H-C2.a.shape[0]-(150 if tall else 64))
        elif i==2: F[:]=S3.at(k); put(F,C3,-(1-ease((t-.5)/.7))*C3.a.shape[1],H-C3.a.shape[0]-(150 if tall else 64))
        elif i==3:
            if tall: F[:H-ph]=S4.at(k); put(F,P4,0,H-ph); ox,oy=m,H-ph+ry
            else: F[:,half:]=S4.at(k); put(F,P4,0,0); ox,oy=m,ry
            for j,r in enumerate(RL): e=ease((t-.45-j*.22)/.5); put(F,r,ox+(1-e)*30,oy+j*(66 if tall else 68),e)
        elif i==4:
            F[:]=big.u; put(F,T,tx,ty); lit=100*io((t-.5)/2.9); acc=0; done=[]
            for q in st: done.append((acc,acc+q['p'],q['k'])); acc+=q['p']
            for j,(x,y,w,hh) in enumerate(wn):
                q=next((q for q in done if q[0]<=j<q[1]),done[-1]); on=min(1,max(0,lit-j)); c=np.array(SKY)*(1-on)+np.array(WARM if q[2] in('hand','after') else NAVY)*on; F[int(y):int(y+hh),int(x):int(x+w)]=c
            y0=(ty+thh+34+72) if tall else 178
            for j,r in enumerate(SL): e=ease((lit-done[j][0])/10); put(F,r,sx+(1-e)*24,y0+j*(size+(22 if n<=3 else 14)),e)
        elif i==5: F[:]=S6.at(k); put(F,C6,-(1-ease((t-.5)/.7))*C6.a.shape[1],H-C6.a.shape[0]-(150 if tall else 64))
        else:
            if tall: F[:480]=S7.at(k)
            else: F[:,:W-690]=S7.at(k)
            put(F,E,EX,EY)
        if i!=6: put(F,tab,0,0)
    use=[i for i in range(7) if dur[i]>0]; t0=[];x=0
    for i in use: t0.append(x); x+=dur[i]
    N=int(x*FPS); X=.55; mus=R+'gen/music/'+'abcd'[seed%4]+'.wav'
    ff=subprocess.Popen(['ffmpeg','-y','-loglevel','error','-f','rawvideo','-pix_fmt','rgb24','-s',f'{W}x{H}','-r',str(FPS),'-i','-','-i',mus,'-map','0:v','-map','1:a','-t',f'{x:.2f}','-af',f'afade=t=out:st={x-1.6:.2f}:d=1.6','-c:v','libx264','-preset','veryfast','-crf','24','-maxrate','1500k','-bufsize','3000k','-pix_fmt','yuv420p','-threads','1','-c:a','aac','-b:a','96k','-movflags','+faststart','-metadata',f"title={a['title']}",out],stdin=subprocess.PIPE)
    A=np.zeros((H,W,3),np.uint8); B=np.zeros((H,W,3),np.uint8); bar=np.array(SKY,np.uint8)
    for n_ in range(N):
        t=n_/FPS; k=max(j for j in range(len(use)) if t0[j]<=t); u=t-t0[k]
        sc(use[k],u,A)
        if k and u<X:                        # wipe led by a sky-blue bar
            sc(use[k-1],dur[use[k-1]]+u,B); e=io(u/X); ed=int(e*(W+60)); A[:,ed:]=B[:,ed:]; A[:,max(0,ed-34):ed]=bar
        ff.stdin.write(A.tobytes())
    ff.stdin.close(); assert ff.wait()==0; return x
if __name__=='__main__':
    D={a['slug']:a for a in json.load(open(R+'gen/data.json'))}
    for s in sys.argv[1:]:
        for tall,n in((False,'film'),(True,'reel')):
            o=R+f'out/{s}/{n}.mp4'
            if os.environ.get('SKIP') and os.path.exists(o): continue
            t=time.time(); x=make(D[s],tall,o+'.part.mp4'); os.replace(o+'.part.mp4',o); print(s,n,f'{x:.1f}s made in {time.time()-t:.0f}s {os.path.getsize(o)/1e6:.1f}MB',flush=True)
