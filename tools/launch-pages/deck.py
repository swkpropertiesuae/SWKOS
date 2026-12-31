"""presentation.pptx per project: native text, tables and shapes, so staff can edit everything."""
import json,sys,io,os
from multiprocessing import Pool
R=__import__('os').environ['LAUNCH_DIR']+'/'; sys.path.insert(0,R+'gen')
from words import *; import page as PG; from brochure import homes; from map import xy
from pptx import Presentation; from pptx.util import Inches as I,Pt; from pptx.dml.color import RGBColor as C; from pptx.enum.shapes import MSO_SHAPE as S; from pptx.enum.text import PP_ALIGN as AL,MSO_ANCHOR as AN; from pptx.oxml.ns import qn
from lxml import etree; from PIL import Image,ImageDraw,ImageFont; import segno
SKY,INK,SOFT,MIST,LINE,NAVY,WARM,WHITE=[C.from_string(x) for x in('BFE4F9','0E2738','456072','EDF7FD','A9C9DC','2F5F8F','FFD48A','FFFFFF')]
HD,TX='Georgia','Arial'
def build(a):
    d=R+f"out/{a['slug']}/"; P=Presentation(); P.slide_width,P.slide_height=I(13.333),I(7.5); n=a['name']
    outs=[i+1 for i,p in enumerate(a['pics']) if not p['in']]; ins=[i+1 for i,p in enumerate(a['pics']) if p['in']]; used=[]
    def nxt(pref=()):
        L=list(pref)+outs+ins; i=next((x for x in L if x not in used),L[len(used)%len(L)]); used.append(i); return i
    def slide(title,notes):
        s=P.slides.add_slide(P.slide_layouts[5]); t=s.shapes.title; t.text=title; s.notes_slide.notes_text_frame.text=notes; return s,t
    def style(tf,size,font=TX,bold=False,color=INK,al=None,sp=None):
        tf.word_wrap=True; tf.margin_left=tf.margin_right=tf.margin_top=tf.margin_bottom=0
        for p in tf.paragraphs:
            if al: p.alignment=al
            if sp: p.line_spacing=sp
            for r in p.runs: r.font.size=Pt(size); r.font.name=font; r.font.bold=bold; r.font.color.rgb=color
    def head(t,x,y,w,h,size=32,anchor=AN.TOP):
        t.left,t.top,t.width,t.height=I(x),I(y),I(w),I(h); t.text_frame.vertical_anchor=anchor; style(t.text_frame,size,HD,al=AL.LEFT,sp=1.0)
    def text(s,x,y,w,h,v,size=16,**k):
        b=s.shapes.add_textbox(I(x),I(y),I(w),I(h)); b.text_frame.text=v; style(b.text_frame,size,**k); return b
    def rect(s,x,y,w,h,c,line=None):
        r=s.shapes.add_shape(S.RECTANGLE,I(x),I(y),I(w),I(h)); r._element.remove(r._element.find(qn('p:style'))); r.fill.solid(); r.fill.fore_color.rgb=c
        if line: r.line.color.rgb=line; r.line.width=Pt(1)
        else: r.line.fill.background()
        return r
    def pic(s,i,x,y,w,h,src=None,fit=False,alt=None):
        im=Image.open(d+(src or f'p{i:02d}.jpg')).convert('RGB')
        if fit: k=min(w/im.width,h/im.height); nw,nh=im.width*k,im.height*k; x+=(w-nw)/2; y+=(h-nh)/2; w,h=nw,nh
        else:
            r=w/h; iw,ih=im.size; cw,ch=(ih*r,ih) if iw/ih>r else (iw,iw/r); im=im.crop((int((iw-cw)/2),int((ih-ch)/2),int((iw+cw)/2),int((ih+ch)/2)))
        px=int(w*110); 
        if im.width>px: im=im.resize((px,max(1,int(im.height*px/im.width))),Image.LANCZOS)
        b=io.BytesIO(); im.save(b,'JPEG',quality=82); b.seek(0); q=s.shapes.add_picture(b,I(x),I(y),I(w),I(h)); q._element.nvPicPr.cNvPr.set('descr',alt or f'{n}, {picNote(a)}'); return q
    def logo(s,x,y,h): q=s.shapes.add_picture(R+'gen/logo-small.png',I(x),I(y),height=I(h)); q._element.nvPicPr.cNvPr.set('descr','SWK Properties')
    def table(s,x,y,w,rows,cols,size=15,rh=.5,hdr=True,serif0=True,last=False):
        g=s.shapes.add_table(len(rows),len(rows[0]),I(x),I(y),I(w),I(rh*len(rows))); t=g.table; pr=g._element.graphic.graphicData.tbl.tblPr; pr.set('firstRow','1' if hdr else '0'); pr.set('bandRow','0'); st=pr.find(qn('a:tableStyleId')); st.text='{2D5ABB26-0587-4C30-8999-92F81FD0307C}'
        for i,c in enumerate(cols): t.columns[i].width=I(w*c/sum(cols))
        for i,r in enumerate(rows):
            t.rows[i].height=I(rh)
            for j,v in enumerate(r):
                c=t.cell(i,j); c.text=str(v); c.vertical_anchor=AN.MIDDLE; c.margin_left=I(0 if j==0 else .08); c.margin_right=I(0); c.margin_top=c.margin_bottom=I(.02); h=hdr and i==0
                for p in c.text_frame.paragraphs:
                    p.alignment=AL.LEFT if j==0 or v and cols[j]>=3 else AL.RIGHT
                    for q in p.runs: q.font.size=Pt(size-3 if h else size+(2 if j==0 and serif0 else 0)); q.font.name=HD if j==0 and serif0 and not h else TX; q.font.color.rgb=SOFT if h else INK; q.font.bold=bool(last and i==len(rows)-1)
                tc=c._tc.get_or_add_tcPr(); L=etree.SubElement(tc,qn('a:lnB'),w='9525'); f=etree.SubElement(L,qn('a:solidFill')); etree.SubElement(f,qn('a:srgbClr'),val='A9C9DC')
        return t
    def foot(s,v): text(s,.6,7.08,9,.3,v,10,color=SOFT)
    src='Sources: '+' '.join(disclaimer(a))
    s,t=slide(n,f'{tag(a)} {intro(a)}\n\n{src}'); q=pic(s,nxt(),0,0,13.333,7.5); s.shapes._spTree.remove(q._element); s.shapes._spTree.insert(2,q._element)
    long=len(n)>26; rh=3.35 if len(n)>17 else 2.65; r=rect(s,0,7.5-rh,7.2,rh,SKY); s.shapes._spTree.remove(r._element); s.shapes._spTree.insert(3,r._element); head(t,.6,7.5-rh+.3,6.4,rh-1.6,32 if long else 42,AN.TOP); text(s,.6,6.02,6.4,.6,tag(a),15,sp=1.05); text(s,.6,6.72,6.3,.35,f'{WHO}, {TEL}',16,bold=True); rect(s,0,0,2.75,1.35,WHITE); logo(s,.6,.27,.8); cw=len(picNote(a))*.078+.35; rect(s,13.333-cw,7.15,cw,.35,WHITE); text(s,13.333-cw,7.2,cw-.12,.25,picNote(a),10,al=AL.RIGHT)
    s,t=slide(say(a),f'{say(a)} {intro(a)}\n\nThe sales count is from the register, 12 months to {TO}.'); pic(s,nxt(ins),0,0,5.2,7.5); head(t,5.9,.7,6.8,1.7,31); text(s,5.9,2.45,6.8,1,intro(a),16,color=SOFT,sp=1.15)
    f=[('Homes in the project' if a['homesWord']=='homes' else 'Units in the project',f"{a['homes']:,}" if a['homes'] else ''),('Built so far',f"{a['built']:.0f}%, on {a['builtAsOf']}" if a['built'] is not None and a['built']>=1 else 'Not started, or under 1%' if a['built'] is not None else ''),('Handover' if done(a) else 'Planned handover',handfact(a)),('Developer',a['dev']),('Payment plan',planline(a) if a['plan'] else '')]; table(s,5.9,3.65,6.8,[x for x in f if x[1]],[2,2.9],15,.52,hdr=False,serif0=False)
    H=homes(a); reg=isreg(a)
    if H:
        s,t=slide('What buyers paid' if reg else 'Start prices',(priceNote(a) if reg else f'Advertised start prices, checked {ck(a)}. Ask for the current list before you quote them.')); pic(s,nxt(ins),9.2,0,4.133,7.5); head(t,.6,.7,8,.7); text(s,.6,1.45,8,.7,(priceNote(a) if reg else f'From the developer, checked {ck(a)}. Prices can change.')+(f' The advertised start price is {aed(a["start"])}.' if reg and a['start'] else ''),15,color=SOFT,sp=1.1)
        table(s,.6,2.5,8,[['Home',sizeword(a)]+(['AED per sq ft','Sales'] if reg else [])+['Price']]+[[h[0],h[2]+(' sq ft' if h[2] else '')]+([f'{h[3]:,}' if h[3] else '',f'{h[4]:,}' if h[4] else ''] if reg else [])+[aed(h[1])] for h in H],[2.4,2]+([1.5,.9] if reg else [])+[2.2],16,.6)
        if a['few'] and reg: text(s,.6,2.75+.6*(len(H)+1),8,.5,f"{join(a['few'])}: fewer than 10 sales, too few for a fair figure.",13,color=SOFT)
    M=json.load(open(R+'gen/media.json'))[a['slug']]; L=[(p['name'],f"{p['sqft']:,} sq ft in total" if p['sqft'] else 'Layout example',M['plans'][p['f']]) for p in a['plans']]
    if a.get('units'):
        L=[]; 
        for u in a['units']:
            f=M['plans'][u['plans'][0]]
            if f not in [x[2] for x in L]: L.append((u['name'],f"{u['area'][0]:,} sq ft, from {aed(u['price'])}",f))
    for k in range(0,len(L),4):
        s,t=slide('Floor plans','Developer’s plans. Sizes and layouts can change.'); head(t,.6,.5,12,.7); q=L[k:k+4]; m=len(q)
        for i,(nm,sz,f) in enumerate(q):
            if a.get('units'): x,y,w,h=.6+(i%2)*6.2,1.25+(i//2)*2.9,3.2,2.25
            else: w=(12.13-.3*(m-1))/m if m>1 else 8; x,y,h=.6+i*(w+.3),1.5,4.5
            pic(s,0,x,y,w,h,src=f,fit=True,alt=f'{nm} floor plan'); text(s,x,y+h+.05,5.9 if a.get('units') else w,.3,f'{nm}',15,font=HD); text(s,x,y+h+.31,5.9 if a.get('units') else w,.25,sz,12,color=SOFT)
        foot(s,'Developer’s plans. Sizes and layouts can change.')
    if a['plan']:
        s,t=slide('How you pay',f'Advertised plan, checked {ck(a)}. {altnote(a)} The developer sets the exact dates. {"The Dubai Land Department fee is 4% extra." if fee(a) else FEE.format(city(a))}'); rect(s,0,0,3.9,7.5,MIST); villa=a['kind']=='Villa'; ends=[]; acc=0
        for x in a['plan']: acc+=x['p']; ends.append((acc,x['k']))
        col=lambda i:WARM if next((k for v,k in ends if i<v),ends[-1][1]) in('hand','after') else NAVY
        g=s.shapes.add_group_shape()
        def gr(x,y,w,h,c,line=None):
            r=g.shapes.add_shape(S.RECTANGLE,I(x),I(y),I(w),I(h)); r._element.remove(r._element.find(qn('p:style'))); r.fill.solid(); r.fill.fore_color.rgb=c
            if line: r.line.color.rgb=line; r.line.width=Pt(1)
            else: r.line.fill.background()
        if villa:
            for b in range(10): x=.6+(b%2)*1.4; y=5.15-(b//2)*.98; gr(x,y+.1,1.25,.8,WHITE,LINE); gr(x-.05,y,1.35,.1,NAVY)
            for i in range(100): b,j=divmod(i,10); gr(.6+(b%2)*1.4+.09+(j%5)*.22,5.15-(b//2)*.98+(.55 if j<5 else .23),.17,.23,col(i))
        else:
            gr(1.0,.75,1.9,5.35,WHITE,LINE); gr(.93,.65,2.04,.1,NAVY); gr(1.88,.48,.14,.17,NAVY)
            for i in range(100): gr(1.1+(i%5)*.35,5.83-(i//5)*.262,.29,.17,col(i))
        text(s,.4,6.4,3.1,.5,'One window is 1% of the price.',13,al=AL.CENTER)
        head(t,4.5,.6,8.2,.7); text(s,4.5,1.32,8.2,.6,planline(a)+'. '+hand(a)+(' Amounts in AED, from the '+('typical registered' if reg else 'start')+' prices.' if H else ''),14,color=SOFT,sp=1.1)
        Q=H[:5]
        rows=[['','']+[h[0] for h in Q]]+[[pct(x['p']),x['l']]+[f"{h[1]*x['p']/100:,.0f}" for h in Q] for x in a['plan']]+([['4%','Land Department fee, extra']+[f'{h[1]*.04:,.0f}' for h in Q]]+([['','Price and fee together']+[f'{h[1]*1.04:,.0f}' for h in Q]] if Q else []) if fee(a) else [])
        table(s,4.5,2.2,8.2,rows,[.8,3.1 if len(Q)>3 else 3.4]+[1.35]*len(Q),12 if len(Q)>4 else 14,.52 if len(rows)<8 else .47,last=bool(Q) and bool(fee(a))); text(s,4.5,6.35,8.2,.7,f'Advertised plan, checked {ck(a)}. {altnote(a)} The developer sets the exact dates.',11,color=SOFT,sp=1.1)
    if len(a['pics'])>=5:
        s,t=slide('Look around',picNote(a)); pic(s,nxt(),0,0,8.3,7.5)
        for i in range(3): pic(s,nxt(),8.37,i*2.523,4.963,2.453)
        r=rect(s,0,6.05,4.1,1.45,SKY); head(t,.6,6.25,3.4,.6,28); s.shapes._spTree.remove(t._element); s.shapes._spTree.append(t._element); text(s,.6,6.88,3.4,.3,picNote(a),12)
    if a['amen']:
        s,t=slide('What you get',f'Collected from project pages on {ck(a)}. The developer can change them.'); pic(s,nxt(),8.4,0,4.933,7.5); head(t,.6,.7,7.2,.7); 
        if a['amenShared']: text(s,.6,1.4,7.2,.4,a['amenShared']+'.',14,color=SOFT)
        table(s,.6,1.95,7.2,[[k,', '.join([v[0]]+[low(x) for x in v[1:]])] for k,v in a['amen']],[1.6,5.6],14,.66,hdr=False); foot(s,f'Collected from project pages on {ck(a)}. The developer can change them.')
    s,t=slide(a['area'],'Drive times are by road in clear traffic. Map data © OpenStreetMap contributors.'); b=io.BytesIO(); mapimg(a).save(b,'PNG',optimize=True); b.seek(0); q=s.shapes.add_picture(b,0,0,I(7.4),I(7.5)); q._element.nvPicPr.cNvPr.set('descr',f'Map of {city(a)} with {n} marked'); head(t,8,.6,4.75,.95,28 if len(a['area'])<26 else 22); text(s,8,1.5,4.75,.3,'By road in clear traffic'+('.' if a['geoOwn'] else ', from the middle of the area.'),13,color=SOFT); table(s,8,2,4.75,[[x['n'],f"{x['m']} min"] for x in a['drive'][:9]],[3.4,1.2],14,.49,hdr=False,serif0=False); text(s,8,6.98,4.75,.3,'Map data © OpenStreetMap contributors',10,color=SOFT)
    s,t=slide(f'Ask {WHO}',src); pic(s,nxt([1]),0,0,5.2,7.5); rect(s,5.2,0,8.133,7.5,SKY); logo(s,5.9,.65,.95); head(t,5.9,2.0,6.8,.7,34); s.shapes._spTree.remove(t._element); s.shapes._spTree.append(t._element); b=text(s,5.9,2.7,6.9,1,TEL,54,font=HD)
    text(s,5.9,3.8,6.8,1,f'Price list, payment dates, a viewing or a mortgage.\n{MAIL}\n{ADDR}',14,sp=1.2); b=io.BytesIO(); segno.make(PG.BASE+a['slug']+'/',error='m').save(b,kind='png',scale=8,border=2,dark='#0E2738'); b.seek(0); q=s.shapes.add_picture(b,I(5.9),I(4.95),I(1.25),I(1.25)); q._element.nvPicPr.cNvPr.set('descr','QR code to the project page'); u=text(s,7.35,5.1,5.4,.7,f'Film, more pictures and today’s page:\n{PG.BASE}{a["slug"]}/',13,sp=1.2); u.text_frame.paragraphs[1].runs[0].hyperlink.address=PG.BASE+a['slug']+'/'
    text(s,5.9,6.4,6.9,.9,' '.join(disclaimer(a))+' SWK Properties LLC, RERA ORN 51517, licence 1511391.',8,sp=1.05)
    P.core_properties.title=f"{a['title']}, {a['area']}"; P.core_properties.author='SWK Properties'; P.core_properties.subject='Off-plan project presentation'; P.save(d+'presentation.pptx'); return a['slug'],len(P.slides)
F=lambda f,s,w=None:_font(f,s,w)
def _font(f,s,w):
    x=ImageFont.truetype(R+f'gen/fonts/{f}.ttf',s)
    if w: x.set_variation_by_axes([w])
    return x
def mapimg(a):
    im=Image.open(R+f"gen/map-base{'-north' if a.get('north') else ''}.png").convert('RGB'); d=ImageDraw.Draw(im); px,py=[v for v in a['pin']]; f=F('manrope-var',27,600); g=F('marcellus',46); taken=[]
    lab=a['name'] if len(a['name'])<26 else 'The project'; endp=px>640; lb=d.textbbox((px+(-36 if endp else 36),py),lab,font=g,anchor='rm' if endp else 'lm'); taken+=[lb,(px-26,py-26,px+26,py+26)]
    names={x['n'] for x in a['drive']}
    for n,la,lo in PG.LM:
        if n not in names: continue
        x,y=xy(la,lo,bool(a.get('north'))); d.ellipse((x-8,y-8,x+8,y+8),fill='#2F5F8F'); t=PG.SHORT.get(n,n); en=x>760; b=d.textbbox((x+(-16 if en else 16),y),t,font=f,anchor='rm' if en else 'lm')
        if any(b[0]<c[2]+6 and c[0]<b[2]+6 and b[1]<c[3]+4 and c[1]<b[3]+4 for c in taken): continue
        taken.append(b); d.text((x+(-16 if en else 16),y),t,font=f,anchor='rm' if en else 'lm',fill='#0E2738',stroke_width=4,stroke_fill='white')
    d.ellipse((px-25,py-25,px+25,py+25),fill='#2F5F8F',outline='white',width=5); d.ellipse((px-8,py-8,px+8,py+8),fill='white'); d.text((px+(-36 if endp else 36),py),lab,font=g,anchor='rm' if endp else 'lm',fill='#0E2738',stroke_width=5,stroke_fill='white')
    return im.crop((0,0,1176,1192)).quantize(64)
def og(a):
    d=R+f"out/{a['slug']}/"; im=Image.open(d+'p01.jpg').convert('RGB'); W,H=1200,630; k=max(W/im.width,H/im.height); im=im.resize((round(im.width*k),round(im.height*k)),Image.LANCZOS); x,y=(im.width-W)//2,(im.height-H)//2; im=im.crop((x,y,x+W,y+H)); D=ImageDraw.Draw(im); z=74
    while D.textlength(a['name'],font=F('marcellus',z))>900: z-=2
    f=F('marcellus',z); w=max(D.textlength(a['name'],font=f),D.textlength(tag(a),font=F('manrope-var',27,500))); w=min(int(w)+110,1200); D.rectangle((0,H-210,w,H),fill='#BFE4F9'); D.text((56,H-118),a['name'],font=f,anchor='ls',fill='#0E2738'); D.text((56,H-56),tag(a),font=F('manrope-var',27,500),anchor='ls',fill='#0E2738'); D.rectangle((0,0,236,112),fill='white'); l=Image.open(R+'gen/logo-small.png').convert('RGBA'); l=l.resize((round(l.width*74/l.height),74),Image.LANCZOS); im.paste(l,(42,19),l); im.save(d+'og.jpg',quality=84,optimize=True)
def one(a): og(a); return build(a)
if __name__=='__main__':
    if not os.path.exists(R+'gen/logo-small.png'): l=Image.open(R+'gen/swk-logo-horizontal-charcoal.png').convert('RGBA'); l=l.crop(l.getbbox()); l.resize((round(l.width*220/l.height),220),Image.LANCZOS).save(R+'gen/logo-small.png',optimize=True)
    A=json.load(open(R+'gen/data.json')); Z=set(sys.argv[1:]); A=[a for a in A if not Z or a['slug'] in Z]
    with Pool(int(os.environ.get('J','2'))) as p:
        for r in p.imap_unordered(one,A): print(*r,flush=True)
