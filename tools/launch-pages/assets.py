"""Web pictures for each project: p01.jpg (1600 wide, also used in the PDFs) and p01s.webp (800 wide). Floor plans: plan1.jpg."""
import json,os,sys
from multiprocessing import Pool
from PIL import Image,ImageOps
R=__import__('os').environ['LAUNCH_DIR']+'/'
def one(a):
    d=R+'out/'+a['slug']; os.makedirs(d,exist_ok=True); info=[]
    for i,p in enumerate(a['pics'],1):
        im=ImageOps.exif_transpose(Image.open(p['f'])).convert('RGB'); im.thumbnail((1600,1600),Image.LANCZOS); im.save(f'{d}/p{i:02d}.jpg',quality=80,optimize=True,progressive=True)
        s=im.copy(); s.thumbnail((800,1000),Image.LANCZOS); s.save(f'{d}/p{i:02d}s.webp',quality=74,method=4); info.append(im.size)
    pl=[p['f'] for p in a['plans']]+[f for u in a.get('units',[]) for f in u['plans']]
    names={}
    for i,f in enumerate(dict.fromkeys(pl),1):
        im=Image.open(f).convert('RGB'); im.thumbnail((1300,1300),Image.LANCZOS); im.save(f'{d}/plan{i}.jpg',quality=82,optimize=True); names[f]=f'plan{i}.jpg'
    return a['slug'],info,names
if __name__=='__main__':
    A=json.load(open(R+'gen/data.json')); S=set(sys.argv[1:]); A=[a for a in A if not S or a['slug'] in S]
    try: M=json.load(open(R+'gen/media.json'))
    except Exception: M={}
    with Pool(4) as po:
        for s,i,n in po.imap_unordered(one,A): M[s]={'sizes':i,'plans':n}
    json.dump(M,open(R+'gen/media.json','w')); print(len(M))
