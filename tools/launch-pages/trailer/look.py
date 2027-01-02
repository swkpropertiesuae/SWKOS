"""Pictures for the films and posters: the original file, a sky matte, a clean sky behind the building, and the colour grade."""
import os,json,hashlib
import numpy as np,cv2
cv2.setNumThreads(1)
R=os.environ['LAUNCH_DIR']+'/'
def load(a,i):
    """picture i (from 1): the original when it is the same picture and larger, else the page copy"""
    c=cv2.imread(R+f"out/{a['slug']}/p{i:02d}.jpg"); f=a['pics'][i-1]['f'] if i<=len(a['pics']) else ''
    if f and os.path.exists(f):
        o=cv2.imread(f)
        if o is not None and o.shape[1]>c.shape[1]*1.05 and abs(o.shape[1]/o.shape[0]-c.shape[1]/c.shape[0])<.02:
            if o.shape[1]>2600: o=cv2.resize(o,(2600,round(o.shape[0]*2600/o.shape[1])),interpolation=cv2.INTER_AREA)
            return o
    return c
def box(x,r): return cv2.blur(x,(2*r+1,2*r+1),borderType=cv2.BORDER_REFLECT)
def guided(I,p,r,e):
    mI,mp=box(I,r),box(p,r); a=(box(I*p,r)-mI*mp)/(box(I*I,r)-mI*mI+e); b=mp-a*mI; return box(a,r)*I+box(b,r)
def sky(im):
    """0..1 matte of the sky, or None when the picture has no clear sky at its top edge"""
    h0,w0=im.shape[:2]; w=480; h=round(h0*w/w0); s=cv2.resize(im,(w,h),interpolation=cv2.INTER_AREA); g=cv2.cvtColor(s,cv2.COLOR_BGR2GRAY); b=cv2.bilateralFilter(s,7,28,7)
    e=cv2.magnitude(cv2.Sobel(cv2.GaussianBlur(g,(3,3),0),cv2.CV_32F,1,0),cv2.Sobel(cv2.GaussianBlur(g,(3,3),0),cv2.CV_32F,0,1)); wall=(e>62).astype(np.uint8)
    m=np.zeros((h+2,w+2),np.uint8); m[1:-1,1:-1]=wall
    for x in range(3,w-3,8):
        for y in (1,4):
            if m[y+1,x+1]==0: cv2.floodFill(b,m,(x,y),0,(3,3,3),(3,3,3),4|(255<<8)|cv2.FLOODFILL_MASK_ONLY)
    k=(m[1:-1,1:-1]==255).astype(np.uint8); k=cv2.morphologyEx(k,cv2.MORPH_CLOSE,np.ones((5,5),np.uint8)); f=k.mean(); top=k[:6].mean()
    if f<.10 or f>.82 or top<.55: return None
    # colour check: the matte must be one smooth region, bright or blue or warm; then GrabCut sharpens it
    gc=np.where(k==1,cv2.GC_PR_BGD,cv2.GC_PR_FGD).astype(np.uint8); gc[cv2.erode(k,np.ones((9,9),np.uint8))==1]=cv2.GC_BGD; low=cv2.erode(1-k,np.ones((13,13),np.uint8)); gc[low==1]=cv2.GC_FGD
    if (gc==cv2.GC_BGD).sum()<200 or (gc==cv2.GC_FGD).sum()<200: return None
    try: cv2.grabCut(s,gc,None,np.zeros((1,65)),np.zeros((1,65)),2,cv2.GC_INIT_WITH_MASK)
    except cv2.error: return None
    k2=((gc==cv2.GC_BGD)|(gc==cv2.GC_PR_BGD)).astype(np.uint8); n,L,st,_=cv2.connectedComponentsWithStats(k2,connectivity=4); keep=np.zeros_like(k2)
    for j in range(1,n):
        if st[j,1]<=3 or st[j,4]>w*h*.004 and st[j,1]+st[j,3]<h*.62: keep[L==j]=1
    if keep.mean()<.10 or keep[:6].mean()<.5: return None
    # texture inside the sky must stay calm, or it is not sky
    if e[cv2.erode(keep,np.ones((7,7),np.uint8))==1].mean()>17: return None
    G=cv2.cvtColor(im,cv2.COLOR_BGR2GRAY).astype(np.float32)/255; p=cv2.resize(keep.astype(np.float32),(w0,h0),interpolation=cv2.INTER_LINEAR); q=guided(G,p,max(3,w0//260),2e-4); return np.clip((q-.22)/.56,0,1)
def clean(im,m):
    """the sky without the building: what the camera sees when the building moves aside"""
    h,w=im.shape[:2]; q=8; a=cv2.resize(cv2.erode(m,np.ones((9,9))),(w//q,h//q),interpolation=cv2.INTER_AREA); s=cv2.resize(im,(w//q,h//q),interpolation=cv2.INTER_AREA).astype(np.float32); num=s*a[...,None]; den=a.copy(); out=np.zeros_like(s); got=np.zeros_like(a)
    for r in (2,4,8,16,32,64,128):
        n=cv2.GaussianBlur(num,(0,0),r); d=cv2.GaussianBlur(den,(0,0),r); u=np.clip(d*6,0,1)*(1-got); out+=n/(d[...,None]+1e-4)*u[...,None]; got+=u
    out/=np.maximum(got,1e-3)[...,None]; big=cv2.resize(out,(w,h),interpolation=cv2.INTER_CUBIC); M=cv2.erode(m,np.ones((7,7)))[...,None]; M=cv2.GaussianBlur(M,(0,0),3); M=M[...,None] if M.ndim==2 else M
    return np.clip(im*M+big*(1-M),0,255).astype(np.uint8)
GR={'azure':((1.02,1.0,.985),(1.0,1.0,1.0)),'gold':((.94,1.0,1.06),(1.05,1.0,.95)),'dusk':((.97,.985,1.05),(1.10,1.0,.93)),'steel':((1.03,1.0,.96),(1.06,1.01,.96))}
def grade(im,mode,k=1.0):
    """film curve; lights take the first tint, shadows the second (B, G, R)"""
    x=np.arange(256)/255; c=np.clip(x-.075*k*np.sin(2*np.pi*x),0,1); hi,lo=GR[mode]; lut=np.zeros((256,1,3),np.uint8)
    for j in range(3): lut[:,0,j]=np.clip(255*c*(lo[j]*(1-x)+hi[j]*x),0,255)
    return cv2.LUT(im,lut)
def light(im,m=None):
    """x,y (0..1) of the brightest soft area in the upper part: where a flare belongs"""
    g=cv2.GaussianBlur(cv2.resize(cv2.cvtColor(im,cv2.COLOR_BGR2GRAY),(96,48)).astype(np.float32),(0,0),4)[:30]; y,x=np.unravel_index(g.argmax(),g.shape); return (x+.5)/96,(y+.5)/48,float(g.max()/255)
def projects():
    x=R+'hw/extra.json'; return json.load(open(R+'gen/data.json'))+(json.load(open(x)) if os.path.exists(x) else [])
def qrpic(url,px):
    """the Madmoun link of the permit as a QR picture with its quiet border, read back before it is used"""
    from PIL import Image; q=cv2.QRCodeEncoder.create().encode(url); q=cv2.copyMakeBorder(q,2,2,2,2,cv2.BORDER_CONSTANT,value=255) if q[0].min()==0 or q[:,0].min()==0 else q
    k=max(1,px//q.shape[0]); g=cv2.resize(q,None,fx=k,fy=k,interpolation=cv2.INTER_NEAREST); r=cv2.QRCodeDetector().detectAndDecode(cv2.copyMakeBorder(g,40,40,40,40,cv2.BORDER_CONSTANT,value=255))[0]
    if r!=url: raise ValueError('QR code does not read back: '+url)
    return Image.fromarray(g).convert('RGB')
def shows(a): return (f"The pictures are the developer’s images of {a['family']}" if a.get('family') else 'Pictures are the developer’s images')+'; the finished building can differ.'
