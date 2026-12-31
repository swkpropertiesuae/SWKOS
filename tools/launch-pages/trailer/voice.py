"""The narrator: four short lines per film, spoken by a free local voice, warmed and placed in the gaps of the score."""
import os,numpy as np
from scipy.signal import butter,sosfilt,resample_poly,fftconvolve
SLOT=((.7,4.9),(7.9,13.2),(14.2,19.6),(20.8,29.2)); K=None; R=44100
SAY={'DIFC':'D I F C','JVC':'J V C','BBQ':'barbecue','Al Maktoum':'Al Mak-toom','Majan':'Mah-jan','Meydan':'May-dan','Jaddaf':'Jah-daff','Furjan':'Fur-jahn','Arjan':'Ar-jahn','Liwan':'Lee-wahn','Barari':'Bah-rah-ree'}
def speak(t,v,sp):
    global K
    if K is None:
        import onnxruntime as ort; from kokoro_onnx import Kokoro; o=ort.SessionOptions(); o.intra_op_num_threads=int(os.environ.get('VT','1')); m=os.environ['LAUNCH_DIR']+'/hw/models/'; K=Kokoro.from_session(ort.InferenceSession(m+'kokoro.onnx',o,providers=['CPUExecutionProvider']),m+'voices.bin')
    for a,b in SAY.items(): t=t.replace(a,b)
    x,r=K.create(t,voice=v,speed=sp,lang='en-gb' if v[0]=='b' else 'en-us'); return resample_poly(x,147,80)       # 24000 to 44100
def warm(x):
    f=lambda o,fc,k:sosfilt(butter(2,fc,k,fs=R,output='sos'),o); x=f(x,70,'high'); x=x+.35*f(x,220,'low')+.22*f(x,3200,'high'); x=x/np.abs(x).max(); e=np.sqrt(f(x*x,14,'low').clip(1e-6)); x=x/np.maximum(e,.10)**.42; x=x/np.abs(x).max(); n=int(R*.9); r=np.random.default_rng(1).normal(size=n)*np.exp(-np.arange(n)/R*6.5); r=f(r,3800,'low'); r/=np.sqrt((r*r).sum()); w=fftconvolve(np.concatenate([x,np.zeros(n)]),r)[:len(x)+n]; return np.concatenate([x,np.zeros(n)])*.93+w*.13
def track(L,v):
    out=np.zeros(R*60); T=[]
    for (a,b),t in zip(SLOT,L):
        sp=.84; x=speak(t,v,sp)
        if len(x)/R>b-a: x=speak(t,v,min(1.12,sp*len(x)/R/(b-a)*1.02))
        d=len(x)/R; y=warm(x); i=int(a*R); y=y[:len(out)-i]; out[i:i+len(y)]+=y; T.append((a-.1,min(a+d+.45,b+.35),t,round(d-(b-a),2)))
    return out,T
def mix(score,vo):
    """the score steps back under the voice; the whole is set to the loudness that phones and social apps use"""
    e=np.abs(vo); n=int(R*.05); e=np.convolve(e,np.ones(n)/n,'same'); g=(e>.012).astype(np.float32); k=int(R*.35); w=np.hanning(k); g=np.clip(fftconvolve(g,w/w.sum(),'same'),0,1); m=score*(1-.60*g)[:,None]+(vo*.80)[:,None]; rms=np.sqrt((m**2).mean()); m*=.165/rms; return np.tanh(m*1.02)*.94
