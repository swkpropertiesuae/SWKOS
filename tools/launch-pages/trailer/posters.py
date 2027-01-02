import sys; from poster import *
D=projects(); C=json.load(open(R+'hw/copy.json')); n,k=int(sys.argv[1]),int(sys.argv[2])
for a in (D[:int(sys.argv[3])] if len(sys.argv)>3 else D)[k::n]:
    s=a['slug']; o=R+'hw/out/'+s; os.makedirs(o,exist_ok=True); f=o+'/poster.jpg'
    if s not in C or (os.path.exists(f) and not os.environ.get('AGAIN')): continue
    try: im,d=make_poster(a,C[s],C[s]['design']); cv2.imwrite(f,im,[1,90]); d!=C[s]['design'] and print(s,'changed to',d,flush=True)
    except Exception as e: print('FAILED',s,C[s]['design'],repr(e)[:200],flush=True)
