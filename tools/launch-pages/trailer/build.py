"""build.py <what> <slug> ...   what: film, reel, poster or all. Copy lives in copy.json, permits of SWK in permits.json."""
import sys,time; from trailer import *; import voice as V,score as S,soundfile as sf
O=R+'hw/out/'
def main(what,slugs):
    D={a['slug']:a for a in projects()}; C=json.load(open(R+'hw/copy.json')); PM=json.load(open(R+'hw/permits.json')) if os.path.exists(R+'hw/permits.json') else {}
    for s in slugs:
        a,c=D[s],C[s]; o=O+s; os.makedirs(o,exist_ok=True); t=time.time()
        if what in('all','film','reel'):
            w=o+'/sound.wav'; j=o+'/lines.json'
            if not(os.path.exists(w) and os.path.exists(j) and [x[2] for x in json.load(open(j))]==c['lines']): vo,T=V.track(c['lines'],c['voice']); sf.write(w,V.mix(S.make(s,c['mood'],c['open']),vo),V.R); json.dump(T,open(j,'w'))
            T=[x[:3] for x in json.load(open(j))]
            for n in (('film','reel') if what=='all' else (what,)):
                f=f'{o}/{n}.mp4'
                if os.path.exists(f) and not os.environ.get('AGAIN'): continue
                q=make(a,c,n=='reel',f+'.part',w,T,PM.get(s)); os.replace(f+'.part',f); print(s,n,f'{time.time()-t:.0f}s {os.path.getsize(f)/1e6:.1f}MB',q,flush=True); t=time.time()
        if what in('all','poster'):
            import poster as Q; f=o+'/poster.jpg'
            if not os.path.exists(f) or os.environ.get('AGAIN'): im,d=Q.make_poster(a,c,c['design'],PM.get(s)); cv2.imwrite(f,im,[1,90]); print(s,'poster',d,flush=True)
if __name__=='__main__': main(sys.argv[1],sys.argv[2:])
