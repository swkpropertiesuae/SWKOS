"""Four original 26-second pieces for the films: soft piano over warm strings. Made here, so there is nothing to license."""
import numpy as np, subprocess, wave
R=44100; T=26.0; N=int(R*T); rng=np.random.default_rng(7)
def note(m): return 440*2**((m-69)/12)
def piano(m,dur,vel):
    n=int(R*dur); t=np.arange(n)/R; f=note(m); y=np.zeros(n)
    for h,a in enumerate([1,.42,.2,.11,.05,.03],1):
        fh=f*h*np.sqrt(1+.0004*h*h)
        if fh>9000: break
        y+=a*np.sin(2*np.pi*fh*t+h)*np.exp(-t*(1.1+.75*h)*(f/260)**.35)
    y*=1-np.exp(-t*260); y*=np.minimum(1,(dur-t)*8); return y*vel
def pad(m,dur,vel):
    n=int(R*dur); t=np.arange(n)/R; f=note(m); y=np.zeros((n,2))
    for c in (0,1):
        for d in (-.0035,0,.0041):
            for h,a in ((1,1),(2,.28),(3,.1)): y[:,c]+=a*np.sin(2*np.pi*f*h*(1+d*(1 if c else -1))*t+rng.uniform(0,6.28))
    e=np.minimum(1,t/1.6)*np.minimum(1,(dur-t)/1.8); return y*e[:,None]*vel*(.9+.1*np.sin(2*np.pi*.17*t))[:,None]
def verb(x):
    n=int(R*2.6); t=np.arange(n)/R; ir=rng.normal(size=(n,2))*np.exp(-t*2.3)[:,None]; k=np.ones(24)/24
    out=np.zeros((len(x)+n-1,2)); F=2**int(np.ceil(np.log2(len(out))))
    for c in (0,1):
        i=np.convolve(ir[:,c],k,'same'); out[:,c]=np.fft.irfft(np.fft.rfft(x[:,c],F)*np.fft.rfft(i,F),F)[:len(out)]
    return out[:len(x)]/np.abs(out).max()
P=[('a',0,72,[[50,57,62,66,69,76],[47,54,62,66,69,73],[43,50,59,62,66,71],[45,52,57,62,64,69]],[0,2,3,5,4,3,2,4]),
   ('b',3,66,[[48,55,60,64,67,74],[45,52,60,64,67,71],[41,48,57,60,64,69],[43,50,55,60,62,67]],[0,3,5,4,2,3,4,1]),
   ('c',-2,76,[[53,60,65,69,72,79],[50,57,65,69,72,76],[46,53,62,65,69,74],[48,55,60,65,67,72]],[5,3,2,0,2,3,4,3]),
   ('d',5,69,[[45,52,59,60,64,71],[41,48,57,60,64,69],[48,55,60,64,67,74],[43,50,59,62,64,69]],[0,2,4,5,4,3,2,1])]
for name,tr,bpm,ch,pat in P:
    beat=60/bpm; bar=beat*4; dry=np.zeros((N+R*8,2)); i=0; t0=0
    while t0<T-3:
        c=ch[i%4]; 
        q=pad(c[0]+tr,bar*1.25,.05); s=int(t0*R); dry[s:s+len(q)]+=q
        for m in c[2:5]: q=pad(m+tr,bar*1.25,.03); dry[s:s+len(q)]+=q
        if i:
            for j,pi in enumerate(pat):
                if i==1 and j%2: continue
                m=c[pi]+tr+(12 if pi>1 else 0); q=piano(m,2.6,.16*(1.0 if j in(0,4) else .72)*rng.uniform(.88,1.08)); a=int((t0+j*beat/2+rng.uniform(0,.012))*R); pan=.5+.22*np.sin(j)
                dry[a:a+len(q),0]+=q*(1-pan)*1.4; dry[a:a+len(q),1]+=q*pan*1.4
        t0+=bar; i+=1
    dry=dry[:N]; mix=dry/np.abs(dry).max()*.72+verb(dry)*.34; t=np.arange(N)/R; mix*=(np.minimum(1,t/.8)*np.minimum(1,(T-t)/2.6))[:,None]
    mix=np.tanh(mix*1.15); mix=mix/np.abs(mix).max()*.8
    with wave.open(f'music/{name}.wav','wb') as w: w.setnchannels(2); w.setsampwidth(2); w.setframerate(R); w.writeframes((mix*32767).astype('<i2').tobytes())
    print(name,round(float(np.sqrt((mix**2).mean())),3))
