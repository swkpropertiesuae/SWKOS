"""2D plan as SVG from the same layout the 3D picture uses, so both always match."""
import json,math,sys
S=100  # svg units per metre
INK,LINE='#0E1925','#2A92CE'
def svg(path):
    d=json.load(open(path)); L=d['L']; W=L['W']; D=L['D']; ex=max([b[2] for b in L['bal']]+[L['garden'][2] if 'garden' in L else 0,0])
    P=.45; w=(W+2*P)*S; h=(D+ex+2*P)*S; X=lambda x:(x+P)*S; Y=lambda y:(D+ex-y+P)*S; o=[]
    a=lambda s:o.append(s)
    def rect(x0,y0,x1,y1,**k): a(f'<rect x="{X(x0):.0f}" y="{Y(y1):.0f}" width="{(x1-x0)*S:.0f}" height="{(y1-y0)*S:.0f}" '+' '.join(f'{q.replace("_","-")}="{v}"' for q,v in k.items())+'/>')
    def box(x,y,bw,bd,rot,r=6,extra=''): a(f'<g transform="translate({X(x):.0f} {Y(y):.0f}) rotate({-math.degrees(rot):.0f})"><rect x="{-bw*S/2:.0f}" y="{-bd*S/2:.0f}" width="{bw*S:.0f}" height="{bd*S:.0f}" rx="{r}"/>{extra}</g>')
    for k,(x0,y0,x1,y1,t) in L['rooms'].items(): rect(x0,y0,x1,y1,fill='#EAF6FD' if t=='tile' else '#FFFFFF')
    a(f'<g fill="#F4F8FB" stroke="{LINE}" stroke-width="3">')
    for b0,b1,bd in L['bal']: rect(b0,D+.1,b1,D+.1+bd)
    if 'garden' in L: g0,g1,gd=L['garden']; rect(g0,D+.1,g1,D+.1+gd,fill='#EDF7EC')
    a('</g>'); a(f'<g fill="#fff" stroke="#6E8193" stroke-width="2.5">')
    for k,x,y,bw,bd,rot in sorted(d['f'],key=lambda f:f[0]!='rug'):
        if k=='bed': n=2 if bw>1.35 else 1; e=''.join(f'<rect x="{(-bw/2+.08+i*(bw/n))*S:.0f}" y="{(bd/2-.52)*S:.0f}" width="{(bw/n-.16)*S:.0f}" height="{.40*S:.0f}" rx="8"/>' for i in range(n))+f'<path d="M{-bw/2*S:.0f} {(bd/2-.68)*S:.0f}H{bw/2*S:.0f}"/>'; box(x,y,bw,bd,rot,8,e)
        elif k=='sofa': box(x,y,bw,bd,rot,12,f'<path d="M{-bw/2*S+6:.0f} {(bd/2-.24)*S:.0f}H{bw/2*S-6:.0f}"/>')
        elif k=='rug': box(x,y,bw,bd,rot,4) if False else a(f'<g fill="#F4F8FB" stroke="#C9D8E4" stroke-dasharray="8 7">'); 
        elif k=='round': a(f'<circle cx="{X(x):.0f}" cy="{Y(y):.0f}" r="{bw*S/2:.0f}"/>')
        elif k in('seat','chair'): box(x,y,bw,bd,rot,9)
        elif k=='wardrobe': box(x,y,bw,bd,rot,2,''.join(f'<path d="M{(-bw/2+.12+i*.16)*S:.0f} {-bd*S*.32:.0f}v{bd*S*.64:.0f}"/>' for i in range(int((bw-.2)/.16)+1)))
        elif k=='shower': box(x,y,bw,bd,rot,4,f'<path d="M{-bw/2*S:.0f} {-bd/2*S:.0f}L{bw/2*S:.0f} {bd/2*S:.0f}M{bw/2*S:.0f} {-bd/2*S:.0f}L{-bw/2*S:.0f} {bd/2*S:.0f}" stroke="#C9D8E4"/>')
        elif k=='tub': box(x,y,bw,bd,rot,32,f'<rect x="{-bw/2*S+9:.0f}" y="{-bd/2*S+9:.0f}" width="{bw*S-18:.0f}" height="{bd*S-18:.0f}" rx="26"/>')
        elif k=='wc': box(x,y,bw,bd,rot,18)
        elif k=='stairs': box(x,y,bw,bd,rot,0,''.join(f'<path d="M{(-bw/2+bw*i/9)*S:.0f} {-bd/2*S:.0f}v{bd*S:.0f}"/>' for i in range(1,9))+f'<path d="M{-bw*.42*S:.0f} 0H{bw*.40*S:.0f}m-14 -10l14 10l-14 10" stroke="{LINE}"/>')
        elif k=='plant': a(f'<circle cx="{X(x):.0f}" cy="{Y(y):.0f}" r="{bw*S*.42:.0f}" fill="#E3F1E2" stroke="#8DB58A"/>')
        elif k in('counter','table','box'): box(x,y,bw,bd,rot,4)
        if k=='rug': box(x,y,bw,bd,rot,4); a('</g>')
    a('</g>')
    a(f'<g fill="{INK}">')
    for ax,f,p,q,out,ops in d['walls']:
        t=.22 if out else .12; c=p-t/2
        def seg(u,v):
            if v-u<.01: return
            rect(*((u,f-t/2,v,f+t/2) if ax=='h' else (f-t/2,u,f+t/2,v)))
        for s,e,k in sorted(ops): seg(c,s); c=e
        seg(c,q+t/2)
    a('</g>'); a(f'<g fill="none" stroke="{LINE}" stroke-width="3">')
    for ax,f,p,q,out,ops in d['walls']:
        for s,e,k in ops:
            if k in('glass','window'):
                for off in(-.07,0,.07):
                    if ax=='h': a(f'<path d="M{X(s):.0f} {Y(f+off):.0f}H{X(e):.0f}"/>')
                    else: a(f'<path d="M{X(f+off):.0f} {Y(s):.0f}V{Y(e):.0f}"/>')
            else:
                r=(e-s)*S
                if ax=='h': a(f'<path d="M{X(s):.0f} {Y(f):.0f}V{Y(f+e-s):.0f}A{r:.0f} {r:.0f} 0 0 1 {X(e):.0f} {Y(f):.0f}" stroke="{INK}" stroke-width="2.5"/>')
                else: a(f'<path d="M{X(f):.0f} {Y(s):.0f}H{X(f+e-s):.0f}A{r:.0f} {r:.0f} 0 0 0 {X(f):.0f} {Y(e):.0f}" stroke="{INK}" stroke-width="2.5"/>')
    a('</g>'); fs=round(max(26,min(46,w/34))); a(f'<g font-family="Inter,sans-serif" font-weight="600" font-size="{fs}" fill="{INK}" text-anchor="middle" stroke="#fff" stroke-width="{fs*.28:.0f}" paint-order="stroke" stroke-linejoin="round">')
    T=[(x0,y0,x1,y1,L['labels'].get(k,'')) for k,(x0,y0,x1,y1,t) in L['rooms'].items()]+[(b0,D,b1,D+bd,'Balcony') for b0,b1,bd in L['bal']]
    if 'garden' in L: T.append((L['garden'][0],D+1.8,L['garden'][1],D+L['garden'][2]-1,'Garden'))
    for x0,y0,x1,y1,t in T:
        if not t: continue
        ws=t.split(' and '); ln=[t] if len(t)*fs*.56<(x1-x0)*S-24 else ([ws[0]+' and',ws[1]] if len(ws)==2 else t.split(' ')); f2=min(fs,((x1-x0)*S-16)/max(len(q) for q in ln)/.56)
        up=.0 if t in('Balcony','Garden') else (.12*(y1-y0))
        for i,q in enumerate(ln): a(f'<text x="{X((x0+x1)/2):.0f}" y="{Y((y0+y1)/2-up)+(i-(len(ln)-1)/2)*f2*1.15+f2*.35:.0f}"'+(f' font-size="{f2:.0f}"' if f2<fs else '')+f'>{q}</text>')
    a('</g>'); return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w:.0f} {h:.0f}" role="img">'+''.join(o)+'</svg>'
if __name__=='__main__':
    import glob,os; os.makedirs('svg',exist_ok=True)
    for p in glob.glob('js/*.json')+glob.glob('png/*.json'): s=svg(p); open('svg/'+os.path.basename(p)[:-5]+'.svg','w').write(s)
    pick=[k for k in ['studio-399','1-735','2-1354','3-1729','4-0',sorted(glob.glob('svg/house*'))[-1][4:-4],'office-0'] if os.path.exists(f'svg/{k}.svg')]; print([round(os.path.getsize(f'svg/{k}.svg')/1024) for k in pick])
    open('t/p.html','w').write('<body style="margin:0;background:#fff;display:grid;grid-template-columns:repeat(4,1fr);gap:10px">'+''.join(f'<div style="height:560px;display:grid;place-items:center"><img src="../svg/{k}.svg" style="max-width:100%;max-height:540px"></div>' for k in pick))
