"""speaks the lines of the given projects, keeps the finished sound, and reports lines that are too long for their gap"""
import sys; from build import *
D={a['slug']:a for a in projects()}; C=json.load(open(R+'hw/copy.json')); n,k=int(sys.argv[1]),int(sys.argv[2])
for s in list(C)[k::n]:
    o=O+s; os.makedirs(o,exist_ok=True); c=C[s]; j=o+'/lines.json'
    if os.path.exists(j) and [x[2] for x in json.load(open(j))]==c['lines']: continue
    vo,T=V.track(c['lines'],c['voice']); sf.write(o+'/sound.wav',V.mix(S.make(s,c['mood'],c['open']),vo),V.R); json.dump(T,open(j,'w')); bad=[(i+1,x[3]) for i,x in enumerate(T) if x[3]>.25]
    if bad: print(s,bad,flush=True)
