"""One film poster per project, 1080 x 1350. Five designs, chosen by what the pictures can carry; words, colours and pictures are the project's own."""
import sys; from trailer import *
W,H=1080,1350; FOOT=176
def rgb(c): return tuple(int(v) for v in c[::-1])
def L(im): return Image.fromarray(im[...,::-1].copy())
def B(im): return np.asarray(im.convert('RGB'))[...,::-1].copy()
def crop(im,w,h,fx=.5,fy=.5,z=1.):
    ih,iw=im.shape[:2]; k=max(w/iw,h/ih)*z; r=cv2.resize(im,None,fx=k,fy=k,interpolation=cv2.INTER_AREA if k<1 else cv2.INTER_CUBIC); x=int(np.clip(r.shape[1]*fx-w/2,0,r.shape[1]-w)); y=int((r.shape[0]-h)*fy); r=r[y:y+h,x:x+w]
    if k>1.2 and r.ndim==3: r=cv2.addWeighted(r,1.35,cv2.GaussianBlur(r,(0,0),1.6),-.35,0)
    return r
def squeeze(t,z,col,w,k=.50,lh=1.18):
    """the narrow credit lines at the foot of a film poster"""
    f=font('bold',z); W0=int(w/k); P=[]; cur=[]
    for x in t.split('|'):
        x=x.strip()
        if cur and f.getlength('     '.join(cur+[x]))>W0: P.append('     '.join(cur)); cur=[x]
        else: cur.append(x)
    P.append('     '.join(cur)); st=round(z*lh); im=Image.new('L',(W0,st*len(P)+8),0); d=ImageDraw.Draw(im)
    for i,x in enumerate(P): d.text((W0/2,i*st),x,font=f,fill=255,anchor='ma')
    a=np.asarray(im.resize((w,im.height),Image.LANCZOS)); return Art(a,col)
def shadeb(F,a,b,k=.78,col=(26,18,10)):
    g=np.clip((np.linspace(0,1,F.shape[0])-a)/(b-a),0,1)[:,None,None]**1.25*k; return (F*(1-g)+np.array(col)*g).astype(np.uint8)
def shadet(F,b,k=.6,col=(30,20,10)): return shadeb(F[::-1],1-b,1,k,col)[::-1].copy()
def palette(im,sk):
    """a deep and a light tone from the picture itself"""
    s=cv2.resize(im,(80,40)); lab=cv2.cvtColor(s,cv2.COLOR_BGR2HSV).reshape(-1,3).astype(np.float32); w_=lab[:,1]*np.clip(lab[:,2],40,255); hs=np.bincount((lab[:,0]//6).astype(int),w_,30); h=(hs.argmax()+.5)*6
    if 21<h<165: return INK,SKY
    f=lambda s_,v: tuple(int(x) for x in cv2.cvtColor(np.uint8([[[h,s_,v]]]),cv2.COLOR_HSV2BGR)[0,0]); return f(150,58),f(58,246)
def credits(a):
    f=rows(a); c=['SWK PROPERTIES presents',('a development by '+a['dev'].upper()) if a['dev'] else a['things'].upper(),'in '+a['area'].upper()]
    if a['homes']: c.append(f"{a['homes']:,} {'OFFICES' if a['kind']=='Office' else 'HOMES'}")
    am=[x for _,v in a['amen'] for x in v]; PR=['Lagoon','Beach access','Infinity pool','Swimming pool','Padel court','Spa','Golf','Rooftop terrace','Cinema','Gym','Clubhouse','Tennis court','Parks and gardens']; t=[x.upper() for x in PR if x in am][:4]
    if t: c.append('with '+', '.join(t[:-1])+(' and ' if len(t)>1 else '')+t[-1])
    if a['plan']: c.append('payment plan '+' / '.join(f"{q['p']:g}" for q in a['plan']))
    if f: u,p=min(f,key=lambda x:x[1]); c.append(((u.upper()+' ') if u else '')+('around ' if isreg(a) else 'from ')+aed(p))
    return '|'.join(c)
def when(a):
    h=a['hand']
    if done(a): return 'Ready now'
    return ('Handover ' if h and h['text'] else '')+h['text'] if h and h['text'] else ''
def small(a):
    r=rows(a); p='Price: middle of registered sales, 12 months to 28/12/2026, not an offer. ' if r and isreg(a) else f'Price checked {ck(a)}. ' if r else ''
    return p+(f'Payment plan as advertised, checked {ck(a)}. ' if a['plan'] else '')+look.shows(a)
def foot(F,a,permit=None):
    """the sky-blue strip: logo, the one contact, licence, and the permit once SWK has it"""
    y=H-FOOT; F[y:]=SKY; im=L(F); d=ImageDraw.Draw(im); l=Image.open(R+'gen/swk-logo-horizontal-charcoal.png').convert('RGBA'); l=l.resize((round(l.width*104/l.height),104),Image.LANCZOS); im.paste(l,(48,y+22),l)
    x=W-52; d.text((x,y+14),'Shabib Siraj',font=font('serif',34),fill=rgb(INK),anchor='ra'); d.text((x,y+48),'055 155 4680',font=font('serif',66),fill=rgb(INK),anchor='ra')
    t='SWK Properties LLC, RERA ORN 51517'+(f", Trakheesi permit {permit['no']}" if permit else '')+(f", escrow {permit['escrow']}" if permit and permit.get('escrow') else ''); d.text((W/2,H-33),t+'. '+('projects.swk.properties' if not permit else ''),font=font('text',19),fill=rgb(INK),anchor='ma')
    if permit and permit.get('url'):
        g=qrpic(permit['url'],128); im.paste(g,((W-g.width)//2,y+10))
    return B(im)
def block(F,a,col=WHITE,y1=H-FOOT-22,title=True,big=None):
    """bottom of the sheet, read upwards: small print, credits, handover, title"""
    z=fit(small(a),'text',17,W-120,2)[0]; s_=lines(even(small(a),font('text',17),W-120),'text',17,col,lh=1.25,pad=4); y=y1-s_.h/2; put(F,s_,W/2,y,1,.86); y-=s_.h/2+12
    c=squeeze(credits(a),33,col,W-150); y-=c.h/2; put(F,c,W/2,y); y-=c.h/2+8
    if when(a): w_=lines([when(a)],'serif',44,col,.02,pad=10); y-=w_.h/2; put(F,w_,W/2,y); y-=w_.h/2+2
    return y
def names(a,w,n,zs,k='serif',tr=.03,h=9999,lh=1.02):
    """the largest setting that fits in width and height; a lone short word is never left on its own line"""
    zs=list(zs); best=None
    for m in range(1,n+1):
        for z in zs:
            if best and z<=best[0]*(1.25 if m>2 else 1.08): break
            out=[]
            for part in a['name'].upper().split(' – '): out+=even(part,font(k,z),w,tr*z)
            if len(out)>1 and len(out[-1])<=2: out[-2:]=[out[-2]+' '+out[-1]]
            if len(out)==m and m*z*lh<=h and all(width(x,font(k,z),tr*z)<=w for x in out): best=(z,out); break
    if best: return best
    z=zs[-1]; out=even(a['name'].upper().replace(' – ',' '),font(k,z),w,tr*z); return z,out
def tagline(F,t,y,col=WHITE,z=42,w=W-150,**k):
    """one line at the top; draws it and returns where it ends"""
    while z>26 and width(t,font('serif',z),.01*z)>w: z-=1
    A=lines([t] if width(t,font('serif',z),.01*z)<=w else even(t,font('serif',z),w,.01*z),'serif',z,col,.01,lh=1.2,pad=50,**k); put(F,A,W/2,y+A.h/2-42); return y+A.h-84
def halo(F,al,cx,cy,G=None,s=16,top=.72):
    """a soft shadow behind white letters, only as strong as the picture under them is bright; G: also darken this layer"""
    x0,y0=int(cx-al.shape[1]/2),int(cy-al.shape[0]/2); b=cv2.warpAffine(al,np.float32([[1,0,x0],[0,1,y0]]),(W,H)); X=F if G is None else G; lum=cv2.cvtColor(X.astype(np.uint8),cv2.COLOR_BGR2GRAY)[b>128].mean()
    h=cv2.GaussianBlur(cv2.dilate(b,np.ones((25,25),np.uint8)),(0,0),s).astype(np.float32)/255*np.clip((lum-40)/120,.15,top); d=lambda x:(x*(1-h[...,None])).astype(x.dtype); return d(F) if G is None else (d(F),d(G))
def rise(a,c,P,hero):
    """the name weaves through the building under an extended sky"""
    im,sk=hero['im'],hero['sk']; ph=1120; k=crop(np.dstack([im,(sk*255).astype(np.uint8)]),W,ph,hero['f'],1.,1.02); m=k[...,3].astype(np.float32)/255; g=grade(k[...,:3],c['grade'],1.1); sky_=grade(clean(k[...,:3],m),c['grade'],1.1); up=H-ph-0; top_=cv2.resize(cv2.GaussianBlur(sky_[:40],(0,0),30),(W,up)); F=np.zeros((H,W,3),np.uint8); F[:up]=top_; F[up:]=sky_
    F=cv2.GaussianBlur(F,(0,0),1) if False else F; s0=max(0,up-60); mix=np.linspace(0,1,120)[:,None,None]; seam=F[s0:s0+120].astype(np.float32); bl=cv2.GaussianBlur(F,(0,0),26)[s0:s0+120]; w_=1-np.abs(mix*2-1); F[s0:s0+120]=(seam*(1-w_)+bl*w_).astype(np.uint8); F=shadet(F,.62,.72); yt=tagline(F.copy(),c['tag'],48)
    fg=np.zeros((H,W),np.float32); fg[up:]=1-m; z,l=names(a,W-90,3,range(230,70,-6),h=470); th=round(z*1.02)*len(l); F0=(fg*255).astype(np.uint8); best=None
    for cy in range(int(yt+th/2)+6,max(int(yt+th/2)+40,min(680,900-th//2)),24):
        bk,fr,occ,front=weave(l,z,F0,W/2,cy); pl=int(((occ>.05)&(occ<=.4)).sum())+int(front.sum()); sc=min(pl,6)-abs(cy-yt-th/2-60)/90-8*max(0,front.mean()-.4)
        if best is None or sc>best[0]: best=(sc,cy,bk,fr)
    _,cy,bk,fr=best; g4=F.astype(np.float32); g4[up:]=g; F,g4=halo(F,np.maximum(bk,fr),W/2,cy,g4,30,.62); put(F,Art(bk,WHITE,grad=SKY,glow=8),W/2,cy); F=(F*(1-fg[...,None])+g4*fg[...,None]).astype(np.uint8)
    if fr.any(): put(F,Art(fr,WHITE,grad=SKY,shade=10),W/2,cy)
    F=shadeb(F,.52,.80,.94); tagline(F,c['tag'],48,shade=18); block(F,a); return F
def pop(a,c,P,hero):
    """the building breaks out of its frame, on a colour from the picture"""
    im,sk=hero['im'],hero['sk']; deep,lite=palette(im,sk); F=np.zeros((H,W,3),np.uint8); g=np.linspace(0,1,H)[:,None,None]; F[:]=(np.array(lite)*(1-g*.35)+np.array(SKY)*(g*.35)).astype(np.uint8)
    e=block(F,a,deep); hk=fit(c['hook'],'serif',56,W-200,1); HK=lines(hk[1],'serif',hk[0],deep,pad=4); yt=tagline(F,c['tag'],34,deep,38); x0,w_,y0=90,900,404; h_=int(e-HK.h-18-y0); k=crop(np.dstack([im,(sk*255).astype(np.uint8)]),w_,int(h_*1.62),hero['f'],1.); m=k[...,3].astype(np.float32)/255; q=grade(k[...,:3],c['grade'],1.); H1=k.shape[0]; yt=y0+h_-H1
    _,lb=cv2.connectedComponents((m<.5).astype(np.uint8)); keep=np.isin(lb,np.setdiff1d(np.unique(lb[H1-h_]),[0])); m[:H1-h_]=np.where(cv2.dilate(keep.astype(np.uint8),np.ones((5,5),np.uint8))[:H1-h_]>0,m[:H1-h_],1.)   # loose leaves above the frame go
    fg=np.zeros((H,W),np.uint8); ov=max(0,-yt); fg[yt+ov:y0+h_,x0:x0+w_]=(255*(1-m[ov:])).astype(np.uint8); z,l=names(a,W-110,2,range(230,56,-6),h=y0-yt+4)
    cy=yt+(round(z*1.02)*len(l))/2-6+(y0-yt-round(z*1.02)*len(l))*.45; bk,fr,_,_=weave(l,z,fg,W/2,cy); put(F,Art(np.maximum(bk,fr),deep),W/2,cy)
    F[y0:y0+h_,x0:x0+w_]=q[H1-h_:]; f=(1-m)[...,None]; seg=F[yt+ov:y0+h_,x0:x0+w_]; F[yt+ov:y0+h_,x0:x0+w_]=(seg*(1-f[ov:])+q[ov:]*f[ov:]).astype(np.uint8)
    if fr.any(): T=F.copy(); T=halo(T,fr,W/2,cy); put(T,Art(fr,WHITE,shade=10),W/2,cy); q=(fg/255.)[...,None]; F=(F*(1-q)+T*q).astype(np.uint8)
    put(F,HK,W/2,y0+h_+10+HK.h/2); return F
def cutout(a,c,P,hero):
    """the hook is the window: the project is seen through giant letters"""
    F=np.zeros((H,W,3),np.uint8); F[:]=(34,24,14); e=block(F,a); yt=tagline(F,c['tag'],34,MIST,38)+8; z2,l2=names(a,W-110,2,range(130,50,-4),h=190); hn=round(z2*1.05)*len(l2)+20; room=e-hn-yt-10; t=c['hook'].upper(); z=430
    while z>70:
        l=even(t,font('heavy',z),W-90,-.02*z)
        if len(l)<=4 and round(z*.94)*len(l)-z*.2<=room and all(width(x,font('heavy',z),-.02*z)<=W-90 for x in l): break
        z-=6
    st=round(z*.94); b=font('heavy',z).getbbox('H'); hh=st*(len(l)-1)+b[3]-b[1]; y=yt+(room-hh)/2; y0=int(y); im=Image.new('L',(W,H),0); d=ImageDraw.Draw(im)
    for x in l:
        X=(W-width(x,font('heavy',z),-.02*z))/2
        for ch in x: d.text((X,y-b[1]),ch,font=font('heavy',z),fill=255); X+=font('heavy',z).getlength(ch)-.02*z
        y+=st
    G=[grade(crop(p['im'],W,hh+int(z*.25),p['f'],.4),c['grade'],1.15) for p in ([hero]+[p for p in P if p is not hero and not p['inn']])[:4]]; m0=np.asarray(im)[y0:y0+hh+int(z*.25)]>99; g=max(G,key=lambda g:min(cv2.cvtColor(g,cv2.COLOR_BGR2GRAY)[:m0.shape[0]][m0[:g.shape[0]]].mean(),118)-(0 if g is G[0] else 14)); mean=cv2.cvtColor(g,cv2.COLOR_BGR2GRAY).mean(); g=cv2.convertScaleAbs(g,alpha=min(1.9,max(1.08,128/max(mean,1))),beta=14)
    full=np.zeros_like(F); q=min(g.shape[0],H-y0); full[y0:y0+q]=g[:q]; m=np.asarray(im)[...,None]/255.; F=(F*(1-m)+full*m).astype(np.uint8); put(F,lines(l2,'serif',z2,WHITE,.03,lh=1.05,grad=SKY),W/2,e-hn/2-6); return F
def blades(a,c,P,hero):
    """slanted cuts of the project's own pictures, like frames of the film"""
    F=np.zeros((H,W,3),np.uint8); F[:]=(34,24,14); e=block(F,a); yt=tagline(F,c['tag'],34,MIST,40); z,l=names(a,W-100,2,range(150,56,-6),h=290); th=round(z*1.02)*len(l); cyn=e-6-th/2; top_,bot=int(yt)+12,int(cyn+(0 if len(l)<2 else -th*.12)); n=4; hh=bot-top_; sl=int(hh*.30); L4=[p for p in P if p is not hero][:n-1]; L4=[hero]+L4
    while len(L4)<n: L4.append(L4[len(L4)%len(L4)])
    wd=(W+sl)/n
    for i,p in enumerate(L4):
        g=grade(crop(p['im'],int(wd+sl)+4,hh,p['f'],.45),c['grade'],1.1); x=int(i*wd-sl); M=np.zeros((hh,g.shape[1]),np.uint8); cv2.fillPoly(M,[np.array([[sl+7,0],[int(wd+sl)-7,0],[int(wd)-7,hh],[7,hh]],np.int32)],255,cv2.LINE_AA); a0,a1=max(0,x),min(W,x+g.shape[1]); m=M[:,a0-x:a1-x,None]/255.; F[top_:bot,a0:a1]=(F[top_:bot,a0:a1]*(1-m)+g[:,a0-x:a1-x]*m).astype(np.uint8)
    A=lines(l,'serif',z,WHITE,.03,lh=1.02,grad=SKY,shade=30); put(F,A,W/2,cyn); return F
def number(a,c,P,hero):
    """one true figure, as large as the sheet allows, filled with the picture"""
    N=near(a); deep,lite=palette(hero['im'],None); big,cap=(str(N[0][0]),f"minutes to {N[0][1]}, by road") if N and N[0][0]<=12 else (f"{a['homes']:,}",'homes in the whole project') if a['homes'] else (str(N[0][0]),f"minutes to {N[0][1]}, by road")
    F=np.zeros((H,W,3),np.uint8); F[:]=SKY; e=block(F,a,INK); z2,l2=names(a,W-110,2,range(170,50,-4),h=230); hn=round(z2*1.05)*len(l2)+16; T=np.zeros((400,W,3),np.uint8); ht=tagline(T,c['tag'],0,INK,38); z=820
    while z>200 and (width(big,font('heavy',z),-.05*z)>W-70 or font('heavy',z).getbbox('0')[3]-font('heavy',z).getbbox('0')[1]>e-hn-ht-60-64): z-=8
    f=font('heavy',z); b=f.getbbox('0'); im=Image.new('L',(W,H),0); d=ImageDraw.Draw(im); X=(W-width(big,f,-.05*z))/2; hh=b[3]-b[1]; y0=54; 
    for ch in big: d.text((X,y0-b[1]),ch,font=f,fill=255); X+=f.getlength(ch)-.05*z
    G=[grade(crop(p['im'],W,hh+60,p['f'],.55),c['grade'],1.15) for p in ([hero]+[p for p in P if p is not hero and not p['inn']])[:4]]; m0=np.asarray(im)[y0-20:y0+hh+40]>99; gap=lambda g:np.abs(g[m0].astype(np.float32).mean(1)-218).mean(); g=max(G,key=lambda g:gap(g)-(0 if g is G[0] else 14))
    full=np.zeros_like(F); full[y0-20:y0+hh+40]=g; full=np.minimum(full,np.array([236,206,170],np.uint8)); m=np.asarray(im)[...,None]/255.; F=(F*(1-m)+full*m).astype(np.uint8); A=lines([cap],'bold',34,INK,pad=4); y=y0+hh+(20 if ',' not in big else 20+z*.10)+A.h/2; put(F,A,W/2,y); y+=A.h/2; put(F,lines(l2,'serif',z2,INK,.03,lh=1.05),W/2,(y+e-ht)/2+2); tagline(F,c['tag'],e-ht,INK,38); return F
DES=dict(rise=rise,pop=pop,cutout=cutout,blades=blades,number=number)
def make_poster(a,c,design,permit=None):
    P=[]
    for i,p in enumerate(a['pics'],1):
        if len(P)>=9: break
        im=load(a,i); k=None if p['in'] else sky(im); P.append(dict(im=im,sk=k,inn=p['in'],f=focus(im,k)))
    outs=[p for p in P if not p['inn']] or P; sk=[p for p in outs if p['sk'] is not None and .14<p['sk'].mean()<.72]; hero=outs[0]
    if design in('rise','pop'):
        sk=[p for p in sk if p['im'].mean()>62 and p['im'][int(p['im'].shape[0]*.55):].mean()>(66 if design=='pop' else 34)] or ([p for p in sk if p['im'].mean()>50] if design=='rise' else [])
        if sk: hero=outs[0] if any(outs[0] is p for p in sk) else sk[0]
        else: design='blades' if len(P)>=4 else 'cutout'
    return foot(DES[design](a,c,P,hero),a,permit),design
if __name__=='__main__':
    D={a['slug']:a for a in projects()}; out=[]
    for q in sys.argv[1:]:
        s,de,g,hook,tag=q.split('|'); im,de=make_poster(D[s],dict(hook=hook,tag=tag,grade=g),de); out.append(im); print(s,de)
    n=5; o=[cv2.resize(x,(540,675),interpolation=cv2.INTER_AREA) for x in out]; cv2.imwrite(R+'hw/t/posters.jpg',np.vstack([np.hstack(o[i:i+n]) for i in range(0,len(o)//n*n,n)]),[1,90])
