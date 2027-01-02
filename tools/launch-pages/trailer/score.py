"""An original one-minute trailer score per project, made here from oscillators and noise, so there is nothing to license.
96 beats a minute: one bar is 2.5 s, one beat is 15 film frames, so every cut lands on the music."""
import numpy as np,zlib
from scipy.signal import butter,sosfilt,fftconvolve
R=44100; T=60.0; N=int(R*T); B=60/96; BAR=4*B
f0=lambda m:440*2**((m-69)/12)
def lp(x,fc,o=2): return sosfilt(butter(o,min(fc,R*.45),'low',fs=R,output='sos'),x,axis=0)
def hp(x,fc,o=2): return sosfilt(butter(o,fc,'high',fs=R,output='sos'),x,axis=0)
def bp(x,a,b): return sosfilt(butter(2,[a,b],'band',fs=R,output='sos'),x,axis=0)
class Mix:
    def __init__(s,seed): s.dry=np.zeros((N+R*6,2),np.float32); s.wet=np.zeros((N+R*6,2),np.float32); s.r=np.random.default_rng(seed)
    def add(s,t,x,g=1.,pan=0.,wet=.3):
        i=int(t*R); 
        if i<0 or i>=N: return
        if x.ndim==1: x=np.stack([x*np.sqrt((1-pan)/2)*1.414,x*np.sqrt((1+pan)/2)*1.414],1)
        n=min(len(x),len(s.dry)-i); s.dry[i:i+n]+=(x[:n]*g*(1-wet*.5)).astype(np.float32); s.wet[i:i+n]+=(x[:n]*g*wet).astype(np.float32)
def tm(d): return np.arange(int(R*d))/R
def saw(f,t,r,n=5,det=.008):
    y=0
    for k in range(n): ph=(f*(1+det*(k-(n-1)/2)/max(1,n-1)*2)*t+r.random())%1; y=y+(2*ph-1)
    return y/n
def boom(r,d=3.2,lo=34,hi=95): t=tm(d); f=lo+(hi-lo)*np.exp(-t*9); y=np.sin(2*np.pi*np.cumsum(f)/R)*np.exp(-t*1.5); y+=lp(r.normal(size=len(t)),900)*np.exp(-t*22)*1.6; return np.tanh(y*2.2)*.8
def taiko(r,p=1.,d=.9):
    t=tm(d); y=0
    for k in range(3): f=(62*p*(1+.03*k))*(1+.7*np.exp(-t*32)); y=y+np.sin(2*np.pi*np.cumsum(f)/R+k)*np.exp(-t*(6.5+k)); 
    y+=bp(r.normal(size=len(t)),180,1500)*np.exp(-t*42)*1.1; return np.tanh(y*1.3)*.6
def braam(r,m,d=2.4):
    t=tm(d); f=f0(m)*(1-.018*np.clip((t-d*.55)/d,0,1)); ph=np.cumsum(f)/R; y=0
    for k,h in enumerate((1,1,2,2,3,1.5)): y=y+(2*((ph*h*(1+.0035*(k-2.5))+r.random())%1)-1)*(.9 if h<3 else .5)
    y=np.tanh(y*.9); e=np.minimum(1,t/.05)*np.exp(-t*1.05); a=lp(y,420); b=bp(y,300,2600); return (a*1.1+b*np.exp(-t*2.6)*.9)*e+np.sin(2*np.pi*f0(m-12)*t)*e*.8
def strings(r,m,d,att=.5,fc=2600):
    t=tm(d); L=[]
    for c in (0,1): v=1+.0028*np.sin(2*np.pi*(5.1+.3*c)*t+c)*np.minimum(1,t/1.2); L.append(lp(saw(f0(m),t*1.0+0*v,r,6,.011)*1.0,fc))
    e=np.minimum(1,t/att)*np.minimum(1,(d-t)/.5); return np.stack(L,1)*e[:,None]
def choir(r,m,d):
    t=tm(d); L=[]
    for c in (0,1): s=saw(f0(m),t,r,5,.014)+.15*r.normal(size=len(t)); L.append(bp(s,560,900)*1.2+bp(s,1000,1400)*.7+bp(s,2500,3100)*.25)
    e=np.minimum(1,t/.9)*np.minimum(1,(d-t)/.8); return np.stack(L,1)*e[:,None]*1.6
def stac(r,m,d=.24,fc=2100): t=tm(d); return lp(saw(f0(m),t,r,4,.009),fc)*np.exp(-t*13)*np.minimum(1,t/.006)
def piano(m,d=3.4):
    t=tm(d); f=f0(m); y=0
    for h,a in enumerate((1,.46,.22,.12,.06),1): y=y+a*np.sin(2*np.pi*f*h*np.sqrt(1+.0004*h*h)*t+h)*np.exp(-t*(1+.7*h)*(f/260)**.35)
    return y*(1-np.exp(-t*300))*np.minimum(1,(d-t)*6)
def bell(m,d=4.): t=tm(d); f=f0(m); return sum(a*np.sin(2*np.pi*f*h*t)*np.exp(-t*k) for h,a,k in ((1,1,1.1),(2.76,.5,2),(5.4,.22,3.4),(8.9,.1,5)))*.6
def riser(r,d,m):
    t=tm(d); u=t/d; n=r.normal(size=len(t)); out=0
    for a,b,lo,hi in ((0,.35,200,900),(.25,.65,500,2400),(.55,1,1400,7800)): out=out+bp(n,lo,hi)*np.exp(-((u-(a+b)/2)/((b-a)*.45))**2)
    f=f0(m)*2**(u*1.0); y=(2*((np.cumsum(f)/R)%1)-1)*.35+(2*((np.cumsum(f*1.007)/R)%1)-1)*.35; return (out*.8+lp(y,2400)*.8)*u**1.9
def whoosh(r,d=.9,c=.6):
    t=tm(d); u=t/d; e=np.where(u<c,(u/c)**2.4,np.exp(-(u-c)*9)); n=r.normal(size=(len(t),2)); return (bp(n,350,1500)*(1-u)[:,None]+bp(n,900,5200)*u[:,None])*e[:,None]
def swell(r,d=2.4): t=tm(d); n=r.normal(size=(len(t),2)); return hp(n,3800)*((t/d)**3)[:,None]*.5
def crash(r,d=3.2): t=tm(d); n=r.normal(size=(len(t),2)); return hp(n,3200)*np.exp(-t*1.9)[:,None]*.5
def tick(r): t=tm(.05); return hp(r.normal(size=len(t)),2600)*np.exp(-t*120)
# chords as steps from the root, one per bar; the first four are dark, the rest open and bright
PROG={'dark1':[(0,3,7),(-4,0,3),(-9,-5,-2),(-2,2,5)],'dark2':[(0,3,7),(5,8,12),(-4,0,3),(-5,-1,2)],'dark3':[(0,3,7),(-2,2,5),(-4,0,3),(-2,2,5)],'dark4':[(0,3,7),(-4,0,3),(1,5,8),(-5,-1,2)],
      'open1':[(0,4,7),(-5,-1,2),(-3,0,4),(-7,-3,0)],'open2':[(0,4,7),(2,6,9),(-3,0,4),(-5,-1,2)],'open3':[(-3,0,4),(-7,-3,0),(0,4,7),(-5,-1,2)],'open4':[(0,4,7),(-3,0,4),(-7,-3,0),(-5,-1,2)]}
MOT=[(0,2,1,2),(2,1,0,1),(0,1,2,1),(2,0,1,0),(1,2,2,0),(0,0,2,1)]; OST=[(0,0,2,0,1,0,2,1),(0,2,0,2,0,1,0,1),(0,1,2,1,0,1,2,1),(0,0,1,0,0,2,1,2),(2,1,0,2,1,0,2,1)]
def make(slug,mood='dark',opening='slow'):
    seed=zlib.crc32(slug.encode()); M=Mix(seed); r=M.r; root=int(33+seed%8); P=PROG[mood+str(1+(seed>>4)%4)]; mot=MOT[(seed>>7)%6]; ost=OST[(seed>>10)%5]; lead=(seed>>13)%3
    ch=lambda b:P[b%4]
    at=lambda bar,beat=0.:bar*BAR+beat*B
    # act 1, bars 0 to 7: drone, sparse piano or bell, far booms
    t=tm(T-19); d=lp(saw(f0(root),t,r,5,.006)+.5*saw(f0(root+7),t,r,4,.007),260)*np.minimum(1,t/3)*(.75+.25*np.sin(2*np.pi*.09*t)); M.add(0,d,.30,wet=.25)
    if opening=='flash':
        for k in (0,1.5,3,4.5): M.add(at(0,k),boom(r,2.0),.62 if k else .9,wet=.5); M.add(at(0,k),whoosh(r,.5,.1),.12)
    else: M.add(0,boom(r,4),1.,wet=.55)
    M.add(at(2)-2.2,swell(r,2.2),.22,wet=.5); M.add(at(2),boom(r,4),.95,wet=.6); M.add(at(2),bell(root+36+P[0][2]),.16,wet=.9)
    for b in range(0,12):
        c=ch(b)
        for j,k in enumerate((0,1.5,2.5,3) if b>2 else (0,2)):
            m=root+36+c[mot[j]]; M.add(at(b,k)+r.uniform(0,.01),piano(m) if lead!=1 else bell(m,3),(.17 if lead!=1 else .10)*(1 if j==0 else .75),pan=(-.3,.25,-.1,.35)[j],wet=.75)
        if b>=3:
            for q in c: M.add(at(b),strings(r,root+24+q,BAR+.6,.9,1300+90*b),.075+.006*b,wet=.5)
    for b in (3,4,5,6,7): M.add(at(b),taiko(r,.8),.42,wet=.55); M.add(at(b,3.5),taiko(r,.95),.22,wet=.55)
    # act 2, bars 8 to 11: pulse and drums
    for b in range(8,16):
        c=ch(b); up=b>=12; g=(b-8)/8
        for j in range(16 if up else 8):
            k=j*(.25 if up else .5); m=root+(36 if up else 24)+c[ost[j%8]]; M.add(at(b,k),stac(r,m,.24,1500+2600*g),.17+.13*g,pan=.45*(-1)**j,wet=.22)
        for k in ((0,2,3) if not up else (0,1,1.75,2,3,3.5)): M.add(at(b,k),taiko(r,(.8 if k==0 else 1.05)),.55+.25*g,pan=r.uniform(-.3,.3),wet=.35)
        if up:
            for k in np.arange(0,4,.25 if b>=14 else .5): M.add(at(b,k),taiko(r,1.7,.35),.16+.16*g,pan=r.uniform(-.6,.6),wet=.25); M.add(at(b,k),tick(r),.10,pan=.3)
            M.add(at(b),braam(r,root+c[0],2.3),.20+.035*(b-12),wet=.35)
            for q in c: M.add(at(b),strings(r,root+36+q,BAR+.3,.25,2600+300*(b-12)),.10+.012*(b-12),wet=.4)
        else: M.add(at(b),lp(saw(f0(root+c[0]),tm(BAR),r,4),300)*np.minimum(1,(BAR-tm(BAR))*4),.32,wet=.1)
    M.add(at(8)-1.6,whoosh(r,1.7,.94),.30,wet=.4); M.add(at(8),boom(r),.8,wet=.4); M.add(at(12),boom(r),.95,wet=.4); M.add(at(12),crash(r),.18,wet=.4); M.add(at(12)-1.2,whoosh(r,1.3,.92),.3)
    M.add(at(12),riser(r,at(16)-at(12),root+24),.34,wet=.2)
    # the drop: silence, one low heartbeat, then the reveal at bar 17
    M.add(at(16,0),boom(r,1.6,30,60),.5,wet=.7); M.add(at(16,2),taiko(r,.6),.30,wet=.8); M.add(at(16,2.5),taiko(r,.6),.2,wet=.8); M.add(at(17)-1.1,whoosh(r,1.12,.985),.42,wet=.3)
    for b in range(17,21):
        c=ch(b-17); M.add(at(b),boom(r,3.4),1. if b in(17,) else .7,wet=.45); M.add(at(b),braam(r,root+c[0],2.45),.66 if b==17 else .44,wet=.45); M.add(at(b),crash(r),.26 if b==17 else .14,wet=.45)
        for q in c: M.add(at(b),strings(r,root+36+q,BAR+.5,.08,4200),.15,wet=.45); M.add(at(b),choir(r,root+36+q,BAR+.7),.11,wet=.6)
        for j,k in enumerate((0,1,2,3)): M.add(at(b,k),strings(r,root+48+c[mot[j]],B*1.3,.05,5200),.13,wet=.5)
        for k in (0,1,1.5,2,3,3.5): M.add(at(b,k),taiko(r,.8 if k in(0,2) else 1.1),.62,pan=r.uniform(-.3,.3),wet=.35)
        for j in range(16): M.add(at(b,j*.25),stac(r,root+36+c[ost[j%8]],.22,3200),.15,pan=.5*(-1)**j,wet=.2)
    # landing, bars 21 to 23: open chord, piano motif, logo bell
    c=ch(0) if mood=='open' else (0,3,7); M.add(at(21),boom(r,4.5),.9,wet=.6)
    for q in (c[0]-12,)+tuple(c): M.add(at(21),strings(r,root+36+q,7.2,.2,1700),.10,wet=.6)
    for j,k in enumerate((0,1,2,4,5,6,8)): M.add(at(21,k),piano(root+48+c[mot[j%4]],3),.15,pan=.2*(-1)**j,wet=.75)
    M.add(at(21),bell(root+60),.12,wet=.9)
    n=int(R*2.8); tt=np.arange(n)/R; ir=r.normal(size=(n,2))*np.exp(-tt*2.0)[:,None]*np.minimum(1,tt/.012)[:,None]; ir=lp(ir,5200); ir/=np.sqrt((ir**2).sum(0)); W=np.stack([fftconvolve(M.wet[:,i],ir[:,i])[:N] for i in(0,1)],1)
    x=M.dry[:N]+W*1.15; x=hp(x,26); gate=np.ones(N); t=np.arange(N)/R; s=at(16); gate*=1-.0*t; x*=gate[:,None]
    x*=np.minimum(1,(T-t)/1.6)[:,None]; x=np.tanh(x*.95); return (x/np.abs(x).max()*.89).astype(np.float32)
if __name__=='__main__':
    import sys,time,soundfile as sf
    for s,m,o in [q.split(':') for q in sys.argv[2:]]:
        t0=time.time(); x=make(s,m,o); sf.write(f'{sys.argv[1]}/{s}.wav',x,R); e=[round(float(20*np.log10(np.sqrt((x[int(k*2.5*R):int((k+1)*2.5*R)]**2).mean())+1e-6))) for k in range(24)]; print(s,f'{time.time()-t0:.1f}s','loudness per bar',e)
