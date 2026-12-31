"""Night map of Dubai: glowing roads on SWK navy, one raster at 80 px per km. Data © OpenStreetMap contributors."""
import json,math,numpy as np,cv2
W0,E0,S0,N0=54.93,55.53,24.72,25.34; KX=math.cos(math.radians(25.07)); PK=80; KMLAT=110.8
W=round((E0-W0)*KX*111.32*PK); H=round((N0-S0)*KMLAT*PK)
NORTH=(.22,.22)   # as in map.py
def xy(lat,lng,north=False): return (lng-W0-NORTH[0]*north)/(E0-W0)*W,(N0+NORTH[1]*north-lat)/(N0-S0)*H
if __name__=='__main__':
    import sys; nth=sys.argv[1:]==['north']; Q,T=('gen/north/','-north') if nth else ('gen/','')
    P=lambda w: np.array([[round(a*16) for a in xy(g['lat'],g['lon'],nth)] for g in w['geometry']],np.int32)
    im=np.full((H,W),255,np.uint8)
    for w in json.load(open(Q+'coast.json'))['elements']: cv2.polylines(im,[P(w)],False,0,2,cv2.LINE_8,4)
    coast=(im==0); m=np.zeros((H+2,W+2),np.uint8); cv2.floodFill(im,m,(20,20),128); sea=((im==128)*255).astype(np.uint8); sea=cv2.morphologyEx(sea,cv2.MORPH_CLOSE,np.ones((5,5),np.uint8))
    n=[k for k,_,_,_,c in [] ]
    out=np.zeros((H,W,3),np.float32); out[:]=np.array([0x2A,0x1B,0x0F],np.float32)  # land, BGR
    a=cv2.GaussianBlur(sea,(0,0),1.2).astype(np.float32)[...,None]/255; out=out*(1-a)+np.array([0x56,0x36,0x14],np.float32)*a
    ed=cv2.Canny(sea,50,150); sh=cv2.GaussianBlur(cv2.dilate(ed,np.ones((3,3),np.uint8)),(0,0),9).astype(np.float32)[...,None]/255; out+=sh*np.array([0xCE,0x92,0x2A],np.float32)*.55
    L={k:np.zeros((H,W),np.uint8) for k in('m','t','p','s')}
    for w in json.load(open(Q+'roads2.json'))['elements']:
        k={'trunk':'t','primary':'p','secondary':'s'}[w['tags']['highway']]; cv2.polylines(L[k],[P(w)],False,255,{'t':5,'p':3,'s':2}[k],cv2.LINE_AA,4)
    for w in json.load(open(Q+'roads.json'))['elements']: cv2.polylines(L['m'],[P(w)],False,255,7,cv2.LINE_AA,4)
    f=lambda k,s=0:(cv2.GaussianBlur(L[k],(0,0),s) if s else L[k]).astype(np.float32)[...,None]/255
    deep,cer,sky,ice=[np.array(c,np.float32) for c in((0xAB,0x75,0x1C),(0xCE,0x92,0x2A),(0xF4,0xC6,0x60),(0xFF,0xF6,0xE8))]
    g=np.maximum.reduce([f('s')*cer*.42,f('p')*cer*.72+f('p',5)*deep*.35,f('t')*cer*.95+f('t',7)*cer*.6]); out=np.maximum(out,out*.4+g)
    out+=f('m',26)*cer*1.5+f('m',9)*cer*1.25; c=f('m'); out=out*(1-c)+(sky*.55+ice*.45)*c
    out=np.clip(out,0,255).astype(np.uint8); cv2.imwrite(f'plate/base{T}.png',out); cv2.imwrite(f'plate/base{T}.jpg',out,[cv2.IMWRITE_JPEG_QUALITY,90]); print(W,H,sea.mean()/255)
