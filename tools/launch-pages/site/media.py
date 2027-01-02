"""Makes the web pictures of the homes, maps and sheets, and the download thumbnails. Skips what is already there. media.py [homes|maps|sheets|thumbs]"""
import os,sys,glob,json,subprocess
from concurrent.futures import ProcessPoolExecutor
from PIL import Image,ImageOps,ImageFilter
R=os.environ['LAUNCH_DIR']+'/'; O=R+'out/'
def newer(a,b): return not os.path.exists(b) or os.path.getmtime(a)>os.path.getmtime(b)
def web(j):
    a,b,w,q=j
    if newer(a,b): i=Image.open(a); i=i if i.mode=='RGBA' else i.convert('RGB'); i.thumbnail((w,w)); i.save(b,quality=q,method=5)
def pdf(f,out,r):
    subprocess.run(['pdftoppm','-r',str(r),'-f','1','-l','1','-jpeg','-singlefile',f,out[:-4]],check=True); return Image.open(out).convert('RGB')
def thumbs(s):
    d=O+s+'/'; T=f'{R}plate/tmp-{s}'; S=(800,470)
    def put(i,n,y=.5,pad=False): (ImageOps.pad(i,S,Image.LANCZOS,color='#dcebf6',centering=(.5,0)) if pad else ImageOps.fit(i,S,Image.LANCZOS,centering=(.5,y))).save(d+n,quality=80,method=5)
    def tall(i): i=i.crop((0,i.height*300//1920,i.width,i.height*1540//1920)); b=ImageOps.fit(i,S).filter(ImageFilter.GaussianBlur(28)).point(lambda v:v*.6); i=ImageOps.contain(i,S,Image.LANCZOS); b.paste(i,((S[0]-i.width)//2,0)); return b   # the whole picture, so no name is cut
    # the title frame of the film, and the top of the poster
    for f,n,y,at in (('film.mp4','t-film.webp',.5,'44.6'),('reel.mp4','t-reel.webp',.5,'44.6'),('walk.mp4','t-walk.webp',.5,'2.6')):
        if os.path.exists(d+f) and newer(d+f,d+n): subprocess.run(['ffmpeg','-v','error','-y','-ss',at,'-i',d+f,'-frames:v','1',T+'v.jpg'],check=True); v=Image.open(T+'v.jpg').convert('RGB'); put(tall(v) if f=='reel.mp4' else v,n,y); os.remove(T+'v.jpg')
    if os.path.exists(d+'poster.jpg') and newer(d+'poster.jpg',d+'t-poster.webp'): put(Image.open(d+'poster.jpg').convert('RGB'),'t-poster.webp',0)
    if os.path.exists(d+'t-brochure.webp') and not newer(d+'brochure.pdf',d+'t-brochure.webp'): return
    if os.path.exists(d+'brochure.pdf'): put(pdf(d+'brochure.pdf',T+'b.jpg',80),'t-brochure.webp',.4)
    if os.path.exists(d+'payment-plan.pdf'): i=pdf(d+'payment-plan.pdf',T+'p.jpg',90); put(i,'t-plan.webp',0)
    put(Image.open(d+('t-deck.jpg' if s.startswith('the-arts') else 'og.jpg')).convert('RGB'),'t-deck.webp')
    for f in glob.glob(T+'*'): os.remove(f)
if __name__=='__main__':
    what=sys.argv[1:] or ['homes','maps','sheets','thumbs']; J=[]; os.makedirs(O+'_h',exist_ok=True)
    if 'homes' in what:
        J+=[(f,O+'_h/'+os.path.basename(f)[:-4]+'.webp',1280,84) for f in glob.glob(R+'home3d/png/*.png')]
        for f in glob.glob(R+'home3d/svg/*.svg'): open(O+'_h/'+os.path.basename(f),'w').write(open(f).read())
    if 'maps' in what: J+=[(f'{R}plate/map/{p["slug"]}{m}.jpg',f'{O}{p["slug"]}/map{m}.webp',1920,80) for f in ('map','map-north') for p in json.load(open(f'{R}plate/{f}.json'))['P'] for m in ('','-m')]
    if 'sheets' in what: J+=[(f"{R}plate/sheet/{s['slug']}-{s['k']}.jpg",f"{O}{s['slug']}/home-{s['k']}.webp",1920,82) for s in json.load(open(R+'plate/sheet.json')) if os.path.exists(f"{R}plate/sheet/{s['slug']}-{s['k']}.jpg")]
    with ProcessPoolExecutor(3) as x:
        list(x.map(web,J,chunksize=8))
        if 'thumbs' in what: list(x.map(thumbs,[s for s in sorted(os.listdir(O)) if os.path.exists(O+s+'/brochure.pdf')],chunksize=4))
    print(len(J),'pictures checked')
