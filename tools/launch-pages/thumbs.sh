# small pictures for the download list
cd "$LAUNCH_DIR"/out; s=$1; f=""
T=$(mktemp -d); [ -f $s/brochure.pdf ] && pdftoppm -r 40 -f 1 -l 1 -jpeg $s/brochure.pdf $T/b; [ -f $s/payment-plan.pdf ] && pdftoppm -r 60 -f 1 -l 1 -jpeg $s/payment-plan.pdf $T/p
[ -f $s/film.mp4 ] && ffmpeg -v error -y -ss 2.6 -i $s/film.mp4 -frames:v 1 $T/f.jpg; [ -f $s/reel.mp4 ] && ffmpeg -v error -y -ss 2.6 -i $s/reel.mp4 -frames:v 1 $T/r.jpg
python3 - $T $s <<'PY'
import sys,glob
from PIL import Image,ImageOps
T,s=sys.argv[1:]
for k,o,y in(('b','t-brochure',.5),('p','t-plan',0),('f','t-film',.5),('r','t-reel',1)):
    g=glob.glob(f'{T}/{k}*.jpg')
    if not g: continue
    i=Image.open(g[0]).convert('RGB')
    if k in 'pr': i=ImageOps.pad(i,(336,192),Image.LANCZOS,color='#EDF7FD')
    else: i=ImageOps.fit(i,(336,192),Image.LANCZOS,centering=(.5,y))
    i.save(f'{s}/{o}.jpg',quality=82,optimize=True)
c=Image.open(f'{s}/og.jpg'); ImageOps.fit(c,(336,192),Image.LANCZOS,centering=(0,1)).save(f'{s}/t-deck.jpg',quality=82,optimize=True)
PY
rm -rf $T
