"""The one-minute trailer: 24 frames a second, 96 beats a minute, so one beat is 15 frames and every cut lands on the score.
Landscape is a 2.39:1 picture inside 1920 x 1080; tall is a cinema window inside 1080 x 1920, clear of the buttons of the apps."""
import os,sys,json,math,time,zlib,subprocess
import numpy as np,cv2
from PIL import Image,ImageDraw,ImageFont
sys.path[:0]=[os.environ['LAUNCH_DIR']+'/hw',os.environ['LAUNCH_DIR']+'/gen']
from look import *; import look
from words import isreg,done,city,ck
FPS=24; BEAT=15; BAR=60; TOTAL=1440
SKY,DEEP,INK,MIST,NAVY,WHITE,ICE=[tuple(int(h[i:i+2],16) for i in(4,2,0)) for h in('BFE4F9','0A74B0','0E2738','EDF7FD','2F5F8F','FFFFFF','7CCBF5')]   # B, G, R
FONT={'serif':(R+'gen/fonts/marcellus.ttf',None),'text':(R+'gen/fonts/manrope-var.ttf',500),'bold':(R+'gen/fonts/manrope-var.ttf',700),'heavy':(R+'gen/fonts/manrope-var.ttf',800)}; _f={}
def font(k,z):
    z=int(z)
    if (k,z) not in _f:
        f=ImageFont.truetype(FONT[k][0],z)
        if FONT[k][1]: f.set_variation_by_axes([FONT[k][1]])
        _f[k,z]=f
    return _f[k,z]
def width(t,f,tr=0): return f.getlength(t)+tr*max(0,len(t)-1)
def wrap(t,f,w,tr=0):
    out=[];cur=''
    for x in t.split():
        n=(cur+' '+x).strip()
        if width(n,f,tr)<=w or not cur: cur=n
        else: out.append(cur);cur=x
    return out+[cur] if cur else out
def even(t,f,w,tr=0):
    """wrap into lines of similar length, so no single word is left alone"""
    n=len(wrap(t,f,w,tr)); lo,hi=w*.3,w
    if n<2: return wrap(t,f,w,tr)
    for _ in range(12):
        m=(lo+hi)/2; L=wrap(t,f,m,tr)
        if len(L)<=n and all(width(x,f,tr)<=w for x in L): hi=m
        else: lo=m
    return wrap(t,f,hi,tr)
def fit(t,k,z,w,lines,tr=0.):
    while z>18:
        L=even(t,font(k,z),w,tr*z)
        if len(L)<=lines and all(width(x,font(k,z),tr*z)<=w for x in L): return z,L
        z=int(z*.96)
    return z,wrap(t,font(k,z),w,tr*z)
ease=lambda t:0. if t<=0 else 1. if t>=1 else 1-(1-t)**3
io=lambda t:0. if t<=0 else 1. if t>=1 else t*t*(3-2*t)
class Art:
    """a drawing with soft edges: colour already multiplied by its alpha, ready to be laid on a frame"""
    def __init__(s,al,col=WHITE,glow=0,shade=0,grad=None,spread=0):
        h,w=al.shape; a=al.astype(np.float32)/255; c=np.empty((h,w,3),np.float32); c[:]=col
        if grad is not None: g=np.linspace(0,1,h)[:,None,None]; c[:]=np.array(col,np.float32)*(1-g)+np.array(grad,np.float32)*g
        c*=a[...,None]
        if glow: b=cv2.GaussianBlur(a,(0,0),glow); e=(1-a)*b*.5; c+=np.array(ICE,np.float32)*e[...,None]; a=a+e*.35
        if shade: b=np.clip(cv2.GaussianBlur(cv2.dilate(a,np.ones((spread,spread),np.uint8)) if spread else a,(0,0),shade)*1.25,0,1)*(.66 if spread else .62); a=a+(1-a)*b      # a soft dark halo keeps words readable on bright pictures
        s.p=np.dstack([np.clip(c,0,255),np.clip(a*255,0,255)]).astype(np.uint8); s.h,s.w=h,w
def lines(L,k,z,col=WHITE,tr=0.,lh=1.12,align='c',pad=40,**kw):
    f=font(k,z); t=tr*z; W=int(max(width(x,f,t) for x in L))+2*pad; st=round(z*lh); H=st*len(L)+2*pad; im=Image.new('L',(W,H),0); d=ImageDraw.Draw(im)
    for i,x in enumerate(L):
        w=width(x,f,t); X=(W-w)/2 if align=='c' else pad if align=='l' else W-pad-w; y=pad+i*st
        if t:
            for ch in x: d.text((X,y),ch,font=f,fill=255); X+=f.getlength(ch)+t
        else: d.text((X,y),x,font=f,fill=255)
    return Art(np.asarray(im),col,**kw)
def weave(L,z,F0,cx,cy,tr=.03,lh=1.02,pad=40):
    """letters that the building would hide stand in front of it, the others behind: returns both drawings and how much the letters behind are covered"""
    f=font('serif',z); t=tr*z; W=int(max(width(x,f,t) for x in L))+2*pad; st=round(z*lh); H=st*len(L)+2*pad; al=np.zeros((H,W),np.uint8); lab=np.zeros((H,W),np.int32); n=0
    for i,x in enumerate(L):
        X=(W-width(x,f,t))/2; y=pad+i*st
        for ch in x:
            cw=f.getlength(ch)
            if ch!=' ':
                x0,x1=max(0,int(X)-8),min(W,int(X+cw)+12); y0,y1=max(0,y-8),min(H,y+st+14); im=Image.new('L',(x1-x0,y1-y0),0); ImageDraw.Draw(im).text((X-x0,y-y0),ch,font=f,fill=255); q=np.asarray(im); n+=1; o=q>lab_a(al,y0,y1,x0,x1); lab[y0:y1,x0:x1][o]=n; al[y0:y1,x0:x1]=np.maximum(al[y0:y1,x0:x1],q)
            X+=cw+t
    h_,w_=F0.shape; B=np.zeros((H,W),np.float32); x0,y0=int(cx-W/2),int(cy-H/2); a,b,c,d=max(x0,0),max(y0,0),min(x0+W,w_),min(y0+H,h_); B[b-y0:d-y0,a-x0:c-x0]=F0[b:d,a:c]/255.
    m=al.astype(np.float32); occ=np.bincount(lab.ravel(),(m*B).ravel(),n+1)[1:]/np.maximum(np.bincount(lab.ravel(),m.ravel(),n+1)[1:],1); front=occ>.18; pick=np.concatenate([[False],front])[lab]; return np.where(pick,0,al),np.where(pick,al,0),occ,front
def lab_a(al,y0,y1,x0,x1): return al[y0:y1,x0:x1]
def png(path,w):
    im=Image.open(path).convert('RGBA'); im=im.resize((w,round(im.height*w/im.width)),Image.LANCZOS); a=np.asarray(im).astype(np.float32); A=Art(np.zeros((im.height,im.width),np.uint8)); al=a[...,3:]/255; A.p=np.dstack([a[...,2::-1]*al,a[...,3]]).astype(np.uint8); return A
def put(F,A,cx,cy,s=1.,o=1.,band=None):
    """lay art on the frame, centred at cx,cy (parts of a pixel count, so slow moves stay smooth)"""
    if o<=.004: return
    w,h=A.w*s,A.h*s; x0,y0=cx-w/2,cy-h/2; X,Y=math.floor(x0),math.floor(y0); W,H=math.ceil(w)+1,math.ceil(h)+1; a,b,c,d=max(X,0),max(Y,0),min(X+W,F.shape[1]),min(Y+H,F.shape[0])
    if c<=a or d<=b: return
    P=cv2.warpAffine(A.p,np.array([[s,0,x0-a],[0,s,y0-b]],np.float32),(c-a,d-b),flags=cv2.INTER_LINEAR)
    if band is not None:
        x=np.arange(a,c,dtype=np.float32); g=np.exp(-((x-band)/(70*max(s,.6)))**2)*150; al=P[...,3].astype(np.float32)/255; q=np.clip(P[...,:3]+(al*g[None])[...,None],0,255).astype(np.uint8); P=np.dstack([q,P[...,3]])
    if o<1: P=cv2.convertScaleAbs(P,alpha=o)
    r=F[b:d,a:c]; inv=cv2.merge([cv2.bitwise_not(P[...,3])]*3); r[:]=cv2.add(cv2.multiply(r,inv,scale=1/255),P[...,:3])
MOVES={'stand':((1.03,0,.022,0,-1.5,0),(1.12,0,-.012,0,1.5,0)), # zoom, x, y (parts of the frame), yaw, pitch, roll (degrees): from, to
 'push':((1.02,0,.015,0,0,0),(1.17,0,-.012,0,0,0)),'pull':((1.20,0,-.01,0,0,0),(1.04,0,.01,0,0,0)),'rise':((1.10,0,.075,0,-5,0),(1.12,0,-.065,0,4,0)),'fall':((1.12,0,-.07,0,4,0),(1.10,0,.06,0,-4,0)),
 'right':((1.12,-.075,0,4.5,0,0),(1.12,.075,0,-4.5,0,0)),'left':((1.12,.075,0,-4.5,0,0),(1.12,-.075,0,4.5,0,0)),'orbit':((1.10,.05,.02,-8,1,0),(1.17,-.05,-.02,8,-1,0)),'arc':((1.17,-.05,-.01,8,0,.6),(1.09,.05,.02,-8,0,-.6)),
 'low':((1.08,0,-.03,0,7,0),(1.22,0,-.05,0,1,0)),'dutch':((1.24,-.03,0,3,0,-2.6),(1.12,.03,0,-3,0,1.2)),'vert':((1.05,0,.03,0,-3,0),(1.33,0,-.03,0,3,0))}
class Shot:
    def __init__(s,im,w,h,move,sk=None,mode='azure',focus=None,tight=1.,drift=1,rate=1.):
        s.w,s.h,s.m=w,h,MOVES[move]; s.drift=drift; s.rate=rate; ih,iw=im.shape[:2]; k=max(w/iw,h/ih)*1.06*tight; sw,sh=iw*k,ih*k
        fx=.5 if focus is None else focus; vw=min(sw,w*1.34); x0=int(np.clip(sw*fx-vw/2,0,sw-vw)); inter=cv2.INTER_AREA if k<1 else cv2.INTER_CUBIC
        def cut(z): z=cv2.resize(z,(int(sw),int(sh)),interpolation=inter); v=min(z.shape[0],int(h*(1.75 if move in('rise','fall') else 1.34))); y0=int((z.shape[0]-v)*(.38 if tight>1.2 else .5)); return z[y0:y0+v,x0:x0+int(vw)].copy()
        a=cut(im); 
        if k>1.15: a=cv2.addWeighted(a,1.28,cv2.GaussianBlur(a,(0,0),1.4),-.28,0)
        s.lx,s.ly,s.lum=light(a); s.sky=None
        if sk is not None:
            m=np.clip(cut(sk),0,1); s.sky=grade(clean(a,m),mode); f=(1-m)[...,None]; g=grade(a,mode); s.fg=np.dstack([g*f,(1-m)*255]).astype(np.uint8); s.mask=m
        else: s.fg=grade(a,mode)
        s.H,s.W=a.shape[:2]
        if move in('rise','fall') and tight<=1.2: y=max(.06,(s.H/s.h-1)/2*.92); (z0,x0_,_,a0,b0_,c0),(z1,x1_,_,a1,b1_,c1)=s.m; q=1 if move=='rise' else -1; s.m=((1.02,0,y*q,0,-3.5*q,0),(1.05,0,-y*q,0,3.5*q,0))
    def cam(s,t,j=(0,0),far=1.):
        a,b=s.m; z,x,y,yaw,pit,rol=[p+(q-p)*t for p,q in zip(a,b)]; z=1+(z-1)*far; x,y=(x*far+j[0])*s.w,(y*far+j[1])*s.h; f=s.w*1.25; yaw,pit,rol=[math.radians(v*far) for v in(yaw,pit,rol)]
        cy,sy,cp,sp,cr,sr=math.cos(yaw),math.sin(yaw),math.cos(pit),math.sin(pit),math.cos(rol),math.sin(rol)
        Ro=np.array([[cr,-sr,0],[sr,cr,0],[0,0,1.]])@np.array([[1,0,0],[0,cp,-sp],[0,sp,cp]])@np.array([[cy,0,sy],[0,1,0],[-sy,0,cy]])
        P=np.array([[1,0,-s.W/2-x],[0,1,-s.H/2-y],[0,0,0.]]); Q=Ro@P; Q[2]+=np.array([0,0,f/z]); K=np.array([[f,0,s.w/2],[0,f,s.h/2],[0,0,1.]]); return K@Q
    def at(s,t,mid=None,j=(0,0)):
        fl=dict(flags=cv2.INTER_LINEAR,borderMode=cv2.BORDER_REFLECT_101)
        if s.sky is None: s.M=s.cam(t,j); return cv2.warpPerspective(s.fg,s.M,(s.w,s.h),**fl)
        d=.030*s.drift*s.rate*(t-.5); F=cv2.warpPerspective(s.sky,s.cam(t,(j[0]*.4+d,j[1]*.4),.32),(s.w,s.h),**fl)
        if mid: mid(F)
        s.M=s.cam(t,j); g=cv2.warpPerspective(s.fg,s.M,(s.w,s.h),**fl); inv=cv2.bitwise_not(g[...,3]); return cv2.add(cv2.multiply(F,cv2.merge([inv]*3),scale=1/255),g[...,:3])
    def sun(s):
        p=s.M@np.array([s.lx*s.W,s.ly*s.H,1.]); return p[0]/p[2],p[1]/p[2]
def focus(im,sk):
    """where the tall window should look: the highest building, else the busiest part"""
    if sk is not None: q=cv2.resize(1-sk,(96,48)); c=q[:,8:88].sum(0)**3; return float((np.arange(8,88)*c).sum()/c.sum()/96)
    g=cv2.cvtColor(cv2.resize(im,(192,96)),cv2.COLOR_BGR2GRAY); e=np.abs(cv2.Laplacian(cv2.GaussianBlur(g,(0,0),1.2),cv2.CV_32F)).sum(0); return float(.5*.5+.5*(np.arange(192)*e).sum()/e.sum()/192)
class Air:
    """what the lens adds: drifting haze, dust in the light, an anamorphic streak, vignette and film grain"""
    def __init__(s,w,h,seed):
        r=s.r=np.random.default_rng(seed); s.w,s.h=w,h; n=sum(cv2.GaussianBlur(r.normal(size=(120,800)).astype(np.float32),(0,0),k)*k for k in(6,14,30)); n=(n-n.min())/(n.max()-n.min()); y=np.linspace(0,1,120)[:,None]; n=np.clip(n*1.7-.75,0,1)*np.exp(-((y-.62)/.24)**2)
        s.fog=(n[...,None]*np.array([64,56,48])).astype(np.uint8); y,x=np.mgrid[0:h,0:w].astype(np.float32); d=((x/w-.5)*1.02)**2+((y/h-.5)*.92)**2; s.vig=cv2.merge([np.clip(255*(1.04-1.02*d**1.15*1.5),0,255).astype(np.uint8)]*3)
        s.gr=[cv2.merge([r.normal(0,2.6,(h,w)).astype(np.int8).astype(np.int16)]*3) for _ in range(5)]
        q=np.arange(-60,61)/60.; x=np.arange(2*w)/w-1; st=np.exp(-(q[:,None]*7)**2)*np.exp(-(np.abs(x)[None]*2.1)) +.35*np.exp(-(q[:,None]*2.2)**2)*np.exp(-(np.abs(x)[None]*7)); s.st=np.clip(st[...,None]*np.array([235,176,96]),0,255).astype(np.uint8)
        s.dust=[(r.random(),r.random(),r.uniform(1.2,5.5)*(h/900)**.5,r.uniform(-.02,.02),r.uniform(-.035,-.006),r.uniform(.12,.5),r.uniform(0,6.28)) for _ in range(30)]
    def haze(s,F,t,k=1.):
        q=s.w/240; z=cv2.warpAffine(s.fog,np.array([[q,0,-q*9*t],[0,s.h/120,0]],np.float32),(s.w,s.h),flags=cv2.INTER_LINEAR); cv2.add(F,z if k>=1 else cv2.convertScaleAbs(z,alpha=k),F)
    def flare(s,F,x,y,k):
        if k<=.02: return
        x,y=int(np.clip(x,0,s.w-1)),int(y); a,b=max(0,y-60),min(s.h,y+61)
        if b-a<8: return
        z=s.st[a-y+60:b-y+60,s.w-x:2*s.w-x]; F[a:b]=cv2.add(F[a:b],cv2.convertScaleAbs(z,alpha=min(k,1.6)))
    def motes(s,F,t,k=1.):
        for x,y,rad,vx,vy,o,p in s.dust:
            X,Y=((x+vx*t)%1)*s.w,((y+vy*t)%1)*s.h; q=int(rad*3)+2; a,b=int(X)-q,int(Y)-q
            if a<0 or b<0 or a+2*q>=s.w or b+2*q>=s.h: continue
            yy,xx=np.mgrid[0:2*q,0:2*q]; g=np.exp(-((xx+a-X)**2+(yy+b-Y)**2)/(rad*rad)); c=(g[...,None]*np.array([210,215,225])*o*k*(.6+.4*math.sin(p+t*1.7))).astype(np.uint8); F[b:b+2*q,a:a+2*q]=cv2.add(F[b:b+2*q,a:a+2*q],c)
    def film(s,F,n): cv2.multiply(F,s.vig,F,scale=1/255); return cv2.add(F,s.gr[(n*7+n//5)%5],dtype=cv2.CV_8U)
def aed(n): return f'AED {n:,.0f}'
def rows(a):
    if a.get('units'):
        best={}
        for u in a['units']: k={'studio':'Studio','1':'1 bedroom','2':'2 bedrooms','3':'3 bedrooms','ph':'Penthouse'}[u['cat']]; best[k]=min(best.get(k,9e9),u['price'])
        return list(best.items())
    return [(p['unit'],p['price']) for p in a['prices']] or ([('',a['start'])] if a['start'] else [])
def facts(a):
    """three hard facts, each with the small print that belongs to it"""
    out=[]; r=rows(a)
    if r:
        u,p=min(r,key=lambda x:x[1]); w=(u[0].lower()+u[1:] if u and not u[0].isdigit() else u)
        if isreg(a): out.append(('num',f'{u} around' if u else 'Around',aed(p),'Middle of registered sales, 12 months to 28/12/2026. Not an offer.'))
        else: out.append(('num',f'{u} from' if u else 'From',aed(p),f'Advertised price, checked {ck(a)}. Prices can change.'))
    if a['plan']: out.append(('plan','Payment plan',[(q['p'],q['l']) for q in a['plan']],f'Advertised plan, checked {ck(a)}. Confirm before you book.'))
    h=a['hand']
    if done(a): out.append(('num','The building is finished',('Ready since '+h['text']) if h['text'] else 'Ready to move in',''))
    elif h: out.append(('num','Planned handover' if h['src']=='register' else 'Advertised handover',h['text'],'The developer can change the date.'))
    if len(out)<3 and a['homes']: out.append(('num','In the whole project',f"{a['homes']:,} {'offices' if a['kind']=='Office' else 'homes'}",''))
    if len(out)<3: out.append(('num',a['things'],a['area'],city(a)))
    return out[:3]
def near(a):
    n=lambda x:x.replace(' and Dubai Mall','').replace('Dubai International Airport','Dubai airport').replace('Al Maktoum International Airport','Al Maktoum airport').replace('Sharjah International Airport','Sharjah airport')
    return [(d['m'],n(d['n'])) for d in a['drive'][:3]]
TITLE={'sobha-central':1,'sobha-central-phase-i':9,'sobha-central-phase-ii':3,'368-park-ln':5,'reef-997-by-reef':1,'verdana-residence-6':8,'verdana-residence-5':1,'empire-gardens':2,'the-wilds-residences':7,'creek-haven':6,'interstellar-tower':1,'samana-resorts':2,'faradis-tower-by-tiger':1,'greenfield-dubai-south':1,'elvora-by-zoya':1,'sera-gardens-by-vision':1,'grove-ridge':3}   # title picture chosen by eye, where the best fitting one showed a pool or a playground and not the building
def make(a,copy,tall,out,wav,voice,permit=None,only=None,poster=None):
    s=a['slug']; seed=zlib.crc32(s.encode()); rng=np.random.default_rng(seed); W,H=(1080,1920) if tall else (1920,1080); w,h=(1080,1240) if tall else (1920,804); X0,Y0=0,(300 if tall else 138); mode=copy['grade']; U=1.0 if not tall else .8
    P=[]                                          # every picture with its sky, once
    for i,p in enumerate(a['pics'],1):
        im=load(a,i); k=None if p['in'] else sky(im); P.append(dict(im=im,sk=k,inn=p['in'],f=focus(im,k),i=i))
    outs=[p for p in P if not p['inn']] or P; ins=[p for p in P if p['inn']]; tower=[p for p in outs if p['sk'] is not None and .2<p['sk'].mean()<.75]
    hero=outs[0]
    state=dict(n=0); used={}
    def shot(p,move=None,rate=1.):
        c=used.get(p['i'],0); used[p['i']]=c+1; state['n']+=1; big=p['im'].shape[1]>=1500; t=1. if c==0 else (1.5 if c%2 and big else 1.22); f=p['f'] if tall or c==0 else (.32 if c%2 else .68)
        return Shot(p['im'],w,h,move or ('push','right','rise','orbit','pull','left','low','arc')[(state['n']*3+seed)%8],p['sk'] if t<1.3 else None,mode,f if (tall or c) else .5,t,1 if seed>>state['n']%9&1 else -1,rate)
    air=Air(w,h,seed); mid=w/2; cache={}
    # words on the pictures
    hk=copy['hook']; z,L=fit(hk,'serif',92 if not tall else 92,w*(.74 if not tall else .84),2 if not tall else 3,.02); hookA=lines(L,'serif',z,tr=.02,shade=26)
    hz,hL=fit(hk.upper(),'heavy',300 if not tall else 210,w*.88,2 if not tall else 4,-.01); cutm=np.zeros((h,w),np.uint8); im=Image.fromarray(cutm); d=ImageDraw.Draw(im); y=h/2-len(hL)*hz*.52
    for x in hL: d.text((w/2,y+hz*.5),x,font=font('heavy',hz),fill=255,anchor='mm'); y+=hz*1.04
    cutm=np.asarray(im)
    lg=png(R+'gen/swk-logo-horizontal.png',640 if not tall else 620); pres=lines(['presents'],'serif',40,MIST,.18)
    z,L=fit(a['area'],'serif',104 if not tall else 92,w*.8,2); areaA=lines(L,'serif',z,shade=30,align='l'); N=near(a)
    nl=(f"{N[0][0]} minutes to {N[0][1]}, {N[1][0]} to {N[1][1]}, by road" if len(N)>1 else f"{N[0][0]} minutes to {N[0][1]}, by road") if N else city(a); zz=38 if not tall else 40; nearA=lines(wrap(nl,font('text',zz),w*.86),'text',zz,WHITE,lh=1.3,shade=14,align='l')
    cntA=[lines([f"{a['homes']:,}"],'serif',210*U,shade=30),lines(['offices' if a['kind']=='Office' else 'homes'],'text',44,shade=14)] if a['homes'] else None
    nm=a['name']; byl=('A development by '+a['dev']) if a['dev'] else a['things']; by=lines(even(byl,font('text',36 if not tall else 40),w*.86),'text',36 if not tall else 40,WHITE,.02,shade=16); wc={}
    def split(z,w_,n): 
        L=[]
        for part in nm.upper().split(' – '): L+=even(part,font('serif',z),w_,.03*z)
        return L if len(L)<=n and all(width(x,font('serif',z),.03*z)<=w_ for x in L) else None
    def stand(p):
        """the largest size at which the name fits between sky and building with every letter readable"""
        S=Shot(p['im'],w,h,'stand',p['sk'],mode,p['f'] if tall else .5,1.)
        if S.sky is None: return S,None
        F0=cv2.warpPerspective(255-(S.mask*255).astype(np.uint8),S.cam(.45),(w,h)); FA=np.maximum.reduce([F0]+[cv2.warpPerspective(255-(S.mask*255).astype(np.uint8),S.cam(q),(w,h)) for q in(0,1.)]); FA=cv2.dilate(FA,np.ones((21,21),np.uint8)); best=None
        for n in ((1,2) if not tall else (2,3)):
            for z0 in range(330 if not tall else 240,96 if not tall else 84,-14):
                Lt=split(z0,w*.92,n)
                if not Lt: continue
                got=False; th=round(z0*1.02)*len(Lt)
                for cy in np.arange(.16,.60,.055):
                    if cy*h-th/2<h*.035 or cy*h+th/2>h*.86: continue
                    bk,fr,occ,front=weave(Lt,z0,FA,w/2,cy*h); play=int(((occ>.03)&(occ<=.18)).sum())+int(front.sum())
                    if front.mean()<=.75 and play>=2: got=True; sc=z0*(1+.05*min(play,5))*(1-.5*front.mean())-abs(cy-.34)*90; best=max(best or (0,),(sc,z0,tuple(Lt),float(cy),float(front.mean())))
                if got: break
        return S,best
    C0=[(stand(p),p) for p in ([p for p in outs if p['i']==TITLE.get(s)] or [hero]+[p for p in outs if p is not hero and p['sk'] is not None][:4])]; k0=max(range(len(C0)),key=lambda i:(C0[i][0][1] or (0,))[0]*(2.4 if i==0 else 1.-.10*i)); (H0,behind),hero2=C0[k0]
    if behind:
        hero=hero2; F0=np.maximum.reduce([cv2.warpPerspective(255-(H0.mask*255).astype(np.uint8),H0.cam(q),(w,h)) for q in(0,.45,1.)]); F0=cv2.dilate(F0,np.ones((21,21),np.uint8)); bk,fr,_,_=weave(list(behind[2]),behind[1],F0,w/2,behind[3]*h,pad=90); nameA=Art(bk,WHITE,grad=SKY,glow=10); nameB=Art(fr,WHITE,grad=SKY,shade=26,spread=21) if fr.any() else None
    else: H0,hero=C0[0][0][0],C0[0][1]
    if behind is None:
        for z in range(200 if not tall else 160,40,-6):
            L=split(z,w*.88,2 if not tall else 3)
            if L: break
        nameA=lines(L,'serif',z,tr=.03,lh=1.04,grad=SKY,glow=10,shade=40)
    # captions of the narrator, in the bar under the picture
    cz=31 if not tall else 42; caps=[(b,e,lines(even(t,font('text',cz),W*(.86 if not tall else .84)),'text',cz,MIST,lh=1.28,pad=16)) for b,e,t in voice]
    F3=facts(a); fz=[]
    for k,la,v,ft in F3:
        lab=lines([la],'text',44 if not tall else 46,WHITE,shade=14); foot=lines(even(ft,font('text',24 if not tall else 28),w*.86),'text',24 if not tall else 28,MIST,shade=12) if ft else None
        if k=='num': z,L=fit(v,'serif',220 if not tall else 170,w*.86,2 if tall else 1); fz.append((k,lab,lines(L,'serif',z,shade=34,grad=SKY),foot))
        else:
            n=len(v); cw=(w*.86)/n if not tall else 0; it=[]; z=int(min(190,cw*.42)) if not tall else (150 if n<=3 else 112)
            for p,l in v: f=font('text',34 if not tall else 36); it.append((p,lines([f'{p:g}%'],'serif',z,shade=26,grad=SKY),lines(even(l,f,cw*.86 if not tall else w*.5),'text',34 if not tall else 36,WHITE,lh=1.2,shade=14)))
            fz.append((k,lab,it,foot))
    # the last card: sky blue, the logo, the one contact and what the law asks for
    T=[]; at=lambda b:round(b*BEAT)               # the cut list: start, end, what
    def cut(b0,b1,p,**k): T.append(dict(a=at(b0),b=at(b1),p=p,**k))
    rest=[p for p in outs if p is not hero] or outs; first=next((p for p in rest if p['sk'] is not None),rest[0]); pool=[]; r2=[p for p in rest if p is not first] or rest
    for k in range(max(len(r2),len(ins))): pool+=r2[k:k+1]+ins[k:k+1]
    pool.append(first); op=copy['open']; seq=iter(pool*8); nx=lambda:next(seq)
    if op=='flash':
        for i,b in enumerate((0,1.5,3,4.5)): cut(b,b+1.5 if i<3 else 8,nx(),kind='glimpse')
    else: cut(0,8,first if op=='slow' else hero,kind=op,move='push' if op=='slow' else 'pull')
    cut(8,12,None,kind='logo'); cut(12,20,nx(),kind='place',move='right' if seed&1 else 'left')
    for b in (20,24,28): cut(b,b+4,nx())
    for i,b in enumerate((32,36,40,44)): cut(b,b+4,nx(),kind='count' if i==1 and a['homes'] else None)
    ws=copy['words']; tri=copy['cut']=='split' and len(P)>=8
    if tri:
        for b in (48,52): cut(b,b+4,[nx(),nx(),nx()],kind='tri')
    else:
        for i,b in enumerate((48,50,52,54)): cut(b,b+2,nx(),kind='word',word=ws[i] if i<len(ws) else None,move=('dutch','vert','right','low')[i])
    for b in (56,57,58,59): cut(b,b+1,nx(),kind='hit',move=('vert','dutch','left','orbit')[b%4])
    for i in range(8): cut(60+i*.5,60.5+i*.5,nx(),kind='hit',move=('vert','dutch')[i%2])
    cut(64,68,None,kind='black'); cut(68,74,hero,kind='title')
    for i,b in enumerate((74,77.5,81)): cut(b,(77.5,81,84)[i],[hero,nx(),nx()][i] if i else nx(),kind='fact',f=F3[i],move=('left','vert','right')[i])
    cut(84,96,hero,kind='end',move='push')
    EW,EH,EX,EY=(860,1080,1060,0) if not tall else (1080,1010,0,910); E=np.zeros((EH,EW,3),np.uint8); E[:]=SKY; pil=Image.fromarray(E[...,::-1].copy()); d=ImageDraw.Draw(pil); mx=84 if not tall else 76; rgb=lambda c:c[::-1]
    l2=Image.open(R+'gen/swk-logo-horizontal-charcoal.png').convert('RGBA'); lh_=118 if not tall else 120; l2=l2.resize((round(l2.width*lh_/l2.height),lh_),Image.LANCZOS); y=96 if not tall else 62; pil.paste(l2,(mx-8,y),l2); y+=lh_+(58 if not tall else 38)
    z,L=fit(nm,'serif',66 if not tall else 68,EW-2*mx,2)
    for x in L: d.text((mx,y),x,font=font('serif',z),fill=rgb(INK)); y+=round(z*1.12)
    f=font('text',30 if not tall else 33); y+=14
    for x in wrap('Prices, floor plans and payment plan:',f,EW-2*mx)+['projects.swk.properties']: d.text((mx,y),x,font=font('bold',f.size) if x.startswith('projects') else f,fill=rgb(INK)); y+=round(f.size*1.42)
    y+=30 if not tall else 22; d.text((mx,y),'Shabib Siraj',font=font('serif',50 if not tall else 52),fill=rgb(INK)); y+=62 if not tall else 64; z=fit('055 155 4680','serif',116 if not tall else 128,EW-2*mx,1)[0]; d.text((mx-4,y),'055 155 4680',font=font('serif',z),fill=rgb(INK)); y+=round(z*1.2)
    q=None
    if permit:
        g=qrpic(permit['url'],190) if permit.get('url') else None; y+=6; d.text((mx,y),f"Trakheesi permit {permit['no']}",font=font('bold',28 if not tall else 30),fill=rgb(INK)); y+=44
        if g: pil.paste(g,(EW-mx-g.width,EH-40-g.height))
        if permit.get('escrow'): d.text((mx,y),f"Escrow account {permit['escrow']}",font=font('text',24),fill=rgb(INK)); y+=38
    hs=a['hand']; lt=' '.join(x for x in (f"Developer: {a['dev']}." if a['dev'] else '',f"{'Completed' if done(a) else 'Planned completion'}: {hs['text']}." if hs and hs['text'] else '',look.shows(a),'SWK Properties LLC, RERA ORN 51517, info@swkpropertiesuae.com') if x); f=font('text',21 if not tall else 24); LL=wrap(lt,f,EW-2*mx-(g.width+24 if permit and permit.get('url') else 0)); yy=EH-(48 if not tall else 60)-len(LL)*round(f.size*1.36)
    for x in LL: d.text((mx,yy),x,font=f,fill=rgb(INK)); yy+=round(f.size*1.36)
    end=np.asarray(pil)[...,::-1].copy()
    ESh=Shot(hero['im'],*( (1100,1080) if not tall else (1080,930)),'push',None,mode,hero['f'],1.)
    hits=[at(b) for b in (0,8,32,48,68,72,76,80,84)]
    gy=np.linspace(0,1,h)[:,None]; gx=np.linspace(0,1,w)[None]; low_=cv2.merge([np.clip(255*(1-.72*np.clip((gy-.42)/.58,0,1)*np.clip(1.25-gx*.9,0,1)),0,255).astype(np.uint8)]*3)
    lowb=(np.clip((gy-.74)/.2,0,1)*np.ones((1,w))).astype(np.float32)[...,None]
    def shake(n):
        v=0
        for q in hits:
            if 0<=n-q<14: v=max(v,(.0075 if q in(at(68),) else .004)*math.exp(-(n-q)/4.5))
        return (v*math.sin(n*2.7),v*math.cos(n*3.4))
    def scene(c,n,F):
        """one frame of one cut, on the film window"""
        k=c.get('kind'); u=(n-c['a'])/max(1,c['b']-c['a']); f=n-c['a']; sec=f/FPS; j=shake(n); hh=(math.sin(n*.031)*.0016,math.sin(n*.043+1)*.0016); j=(j[0]+hh[0],j[1]+hh[1])
        if k in('logo','black'):
            F[:]=0
            if k=='logo':
                air.motes(F,n/FPS,.8); o=ease(f/12)*(1-io((f-50)/10)); air.flare(F,mid+(u-.5)*w*.5,h*.44,1.5*math.exp(-f/16)+.22*o); put(F,lg,mid,h*.44,1.05-.05*ease(f/50),o,band=mid-420+f*24 if f<44 else None); put(F,pres,mid,h*.44+190,1+.02*u,ease((f-18)/16)*(1-io((f-50)/10)))
            return F
        if k=='tri':
            F[:]=0; gap=10; n3=3; 
            if tall: ph=(h-2*gap)//3; box3=[(0,i*(ph+gap),w,ph) for i in range(3)]
            else: pw=(w-2*gap)//3; box3=[(i*(pw+gap),0,pw,h) for i in range(3)]
            for i,(x,y,ww,hh2) in enumerate(box3):
                key=(c['a'],i)
                if key not in cache: p=c['p'][i]; cache[key]=Shot(p['im'],ww,hh2,('rise','fall','rise')[i] if not tall else ('right','left','right')[i],p['sk'],mode,p['f'],1.)
                e=ease((f-i*BEAT/2)/9); q=cache[key].at(min(1,max(0,u)),None,j)
                if e<=0: continue
                if tall: o=int((1-e)*ww*(-1)**i); a0,a1=max(0,o),min(ww,ww+o); F[y:y+hh2,a0:a1]=q[:,a0-o:a1-o]
                else: o=int((1-e)*hh2*(-1)**i); a0,a1=max(0,o),min(hh2,hh2+o); F[a0:a1,x:x+ww]=q[a0-o:a1-o]
            return F
        key=c['a']
        if key not in cache:
            for q in [q for q in cache if (q[0] if isinstance(q,tuple) else q)<c['a']-240]: del cache[q]
            cache[key]=H0 if k=='title' else ESh if k=='end' else shot(c['p'],c.get('move'))
        S=cache[key]; e=u+.06*math.sin(2*math.pi*u)/(2*math.pi) if k not in('hit','word') else 1-(1-u)**1.7
        if k=='title':
            tt=ease(f/20); sc=.93+.07*tt+.035*u; cyy=(behind[3] if behind else .46)*h; band=mid-w*.6+(f-14)*w*.028 if f>14 else None
            if behind: G=S.at(e,lambda B:(cv2.convertScaleAbs(B,B,alpha=1-.52*min(1,f/6)),put(B,nameA,mid,cyy,sc,min(1,f/7),band=band)),j)
            if behind and nameB: G=cv2.convertScaleAbs(G,alpha=1-.13*min(1,f/6)); put(G,nameB,mid,cyy,sc,min(1,f/7),band=band)
            else: G=cv2.convertScaleAbs(S.at(e,None,j),alpha=1-.38*min(1,f/8)); put(G,nameA,mid,cyy,sc,min(1,f/7),band=band)
            air.haze(G,n/FPS,1.); x,y=S.sun(); air.flare(G,x,y,1.5*math.exp(-f/20)+.30*S.lum); air.motes(G,n/FPS); o=ease((f-20)/14); G=cv2.convertScaleAbs(G*(1-o*.66*lowb)) if o>0 else G; put(G,by,mid,h-(74 if not tall else 96),1+.015*u,ease((f-26)/14)); return G
        G=S.at(e,None,j)
        if k=='fact':
            B=cv2.resize(cv2.GaussianBlur(cv2.resize(G,None,fx=.25,fy=.25,interpolation=cv2.INTER_AREA),(0,0),3.2),(w,h),interpolation=cv2.INTER_LINEAR); G=cv2.convertScaleAbs(B,alpha=.50); air.motes(G,n/FPS); kind,lab,v,foot=c['f_']; sl=1+.30*math.exp(-f/2.2)+.02*u; o=min(1,f/3)
            put(G,lab,mid,h*(.27 if not tall else .16),1,ease((f-3)/8))
            if kind=='num': put(G,v,mid,h*.50,sl,o,band=mid-w*.6+(f-6)*w*.035 if f>6 else None)
            else:
                m=len(v); acc=0; tot=sum(p for p,_,_ in v); bw=w*.80; y=h*(.76 if not tall else .84); g=io((f-4)/30)
                for i,(p,A,Lb) in enumerate(v):
                    e2=ease((f-i*4)/7); 
                    if not tall: x=w*.07+(i+.5)*(w*.86)/m; put(G,A,x,h*.46,1+.22*(1-e2),e2); put(G,Lb,x,h*.62,1,e2)
                    else: yy=h*(.30+.50*(i+.5)/m-.02); put(G,A,w*.27,yy,1+.22*(1-e2),e2); put(G,Lb,w*.68,yy+8,1,e2)
                    x0=(w-bw)/2+bw*acc/tot; x1=x0+bw*p/tot*g; cv2.rectangle(G,(int(x0)+3,int(y)),(max(int(x0)+3,int(x1)-3),int(y)+14),(ICE,WHITE,SKY,(235,190,120))[i%4],-1); acc+=p
            if foot: put(G,foot,mid,h*.905,1,ease((f-8)/8))
            return G
        if k in('glimpse',): 
            v=1.9*math.exp(-f/5.) if f>1 else 1.9
            G=cv2.convertScaleAbs(G,alpha=min(1.9,v)) if v>.02 else np.zeros_like(G)
            if n>=at(5): put(G,hookA,mid,h*.5,1+.03*(n-at(5))/45,ease((n-at(5))/10)*(1-io((n-at(7.4))/8)))
            return G
        if k=='mask':
            q=io((f-84)/36); z=1+.10*f/84+ (math.exp(q*4.2)-1); M=cv2.warpAffine(cutm,np.array([[z,0,mid*(1-z)-q*0],[0,z,h/2*(1-z)]],np.float32),(w,h),flags=cv2.INTER_LINEAR); o=ease(f/14)
            if q>.86: M=cv2.max(M,int(255*(q-.86)/.14))
            air.haze(G,n/FPS,.7); return cv2.multiply(G,cv2.merge([M]*3),scale=o*1.1/255)
        air.haze(G,n/FPS,.9 if not c['p']['inn'] else .35); x,y=S.sun(); air.flare(G,x,y,(.42*S.lum if not c['p']['inn'] else .12)+(.9*math.exp(-f/6) if k in('hit','word') else 0)); air.motes(G,n/FPS,.8)
        if k=='slow': o=ease((f-20)/16)*(1-io((f-106)/12)); G=cv2.convertScaleAbs(G,alpha=1-.36*o); put(G,hookA,mid,h*.56,1+.035*u,ease((f-26)/20)*(1-io((f-106)/12))); 
        if k=='place':
            G=cv2.multiply(G,low_,scale=1/255); m=58 if not tall else 44; o=ease((f-16)/16)*(1-io((f-108)/10)); yb=h-(64 if not tall else 80); put(G,nearA,m+nearA.w/2-40+(1-ease((f-22)/18))*36,yb-nearA.h/2+28,1,ease((f-22)/18)*(1-io((f-108)/10))); put(G,areaA,m+areaA.w/2-40+(1-ease((f-16)/18))*50,yb-nearA.h-areaA.h/2+88,1,o)
        if k=='count' and cntA: o=ease((f-6)/10)*(1-io((f-50)/8)); G=cv2.convertScaleAbs(G,alpha=1-.34*o); put(G,cntA[0],mid,h*.46,1+.12*(1-ease((f-6)/12))+.03*u,o); put(G,cntA[1],mid,h*.46+(128 if not tall else 112),1,ease((f-14)/10)*(1-io((f-50)/8)))
        if k=='word' and c.get('word'):
            if c['a'] not in wc: z,L=fit(c['word'].upper(),'heavy',250 if not tall else 176,w*.9,1,-.01); wc[c['a']]=lines(L,'heavy',z,tr=-.01,shade=36)
            put(G,wc[c['a']],mid,h*.5,1+.35*math.exp(-f/1.8)+.04*u,min(1,(f+1)/2))
        if k in('hit','word') and f<3: G=cv2.blur(G,((121,61,21)[f]*w//1920|1,1))
        return G
    for c in T:
        if c.get('kind')=='fact': c['f_']=fz[F3.index(c['f'])]
    def frame(n):
        c=next(c for c in T if c['a']<=n<c['b']); C=np.zeros((H,W,3),np.uint8); k=c.get('kind')
        if k=='end':
            f=n-c['a']; e=ease(f/16); G=ESh.at((n-c['a'])/(c['b']-c['a'])); 
            if not tall: C[:,:1100]=G; o=int((1-e)*EW); C[:,EX+o:]=end[:,:EW-o]
            else: C[:930]=G; o=int((1-e)*EH); C[EY+o:]=end[:EH-o]
            fd=io((n-1424)/15); return cv2.convertScaleAbs(C,alpha=1-fd) if fd>0 else C
        F=np.zeros((h,w,3),np.uint8); F=scene(c,n,F); f=n-c['a']
        if n in(at(32),at(48),at(68),at(74)) or n in(at(32)+1,at(68)+1): F=cv2.addWeighted(F,.55,np.full_like(F,235),.45,0)
        if n<14 and op!='flash': F=cv2.convertScaleAbs(F,alpha=io(n/14))
        if at(7.6)<=n<at(8): F=cv2.convertScaleAbs(F,alpha=1-io((n-at(7.6))/6))
        if at(31.5)<=n<at(32): F=cv2.convertScaleAbs(F,alpha=1-.8*io((n-at(31.5))/7))
        F=air.film(F,n) if k not in('logo','black') else F; C[Y0:Y0+h,X0:X0+w]=F; sec=n/FPS
        for b,e,A in caps:
            if b<=sec<e: put(C,A,W/2,(Y0+h+(H-Y0-h)/2-2) if not tall else 1540+100,1,min(ease((sec-b)/.25),ease((e-sec)/.25)))
        if tall: put(C,tl,W/2,196,1,0 if k in('logo','black') else .92)
        return C
    tl=png(R+'gen/swk-logo-horizontal.png',230)
    if only is not None: return [frame(n) for n in only]
    br=('1950k','3900k') if not tall else ('1950k','3900k')
    ff=subprocess.Popen(['ffmpeg','-y','-loglevel','error','-f','rawvideo','-pix_fmt','bgr24','-s',f'{W}x{H}','-r',str(FPS),'-i','-','-i',wav,'-map','0:v','-map','1:a','-c:v','libx264','-preset','veryfast','-tune','film','-crf','20','-maxrate',br[0],'-bufsize',br[1],'-pix_fmt','yuv420p','-g','48','-threads','1','-c:a','aac','-b:a','160k','-movflags','+faststart','-t','60','-f','mp4',out],stdin=subprocess.PIPE)
    for n in range(TOTAL): ff.stdin.write(frame(n).tobytes())
    ff.stdin.close(); assert ff.wait()==0; return dict(behind=bool(behind),cuts=len(T))
