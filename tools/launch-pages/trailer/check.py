"""check.py [OpenMontage folder]: every finished film and reel, with OpenMontage's visual_qa: size, length, picture format, sound, loudness, and a visible title frame."""
import sys,os,re,glob,json,subprocess as sp; from concurrent.futures import ThreadPoolExecutor
sys.path.insert(0,sys.argv[1] if len(sys.argv)>1 else '/home/user/openmontageinc/openmontage'); from tools.analysis.visual_qa import VisualQA
H=os.environ['LAUNCH_DIR']+'/hw/'; J=H+'t/checked.json'; done=json.load(open(J)) if os.path.exists(J) else {}
def one(f):
    tall=f.endswith('reel.mp4'); d=VisualQA().execute(dict(operation='probe',input_path=f,expected=dict(width=1080 if tall else 1920,height=1920 if tall else 1080,min_duration=59.9,max_duration=60.2,pixel_format='yuv420p',has_audio=True)))
    if not d.success: return f,[d.error]
    bad=list(d.data['validation_issues']); mb=d.data['file_size_mb']
    if mb>16: bad.append(f'{mb} MB, WhatsApp takes 16')
    e=sp.run(['ffmpeg','-nostats','-i',f,'-vn','-af','ebur128=peak=true','-f','null','-'],capture_output=True,text=True).stderr.split('Summary:')[-1]; I=float(re.search(r'I:\s+(-?[\d.]+)',e)[1]); P=float(re.search(r'Peak:\s+(-?[\d.]+)',e)[1])
    if not -18<I<-14 or P>-1: bad.append(f'loudness {I}, peak {P}')
    for t in (10.5,30.5,45.5,58):
        g=sp.run(['ffmpeg','-v','error','-ss',str(t),'-i',f,'-frames:v','1','-vf','scale=64:64,format=gray','-f','rawvideo','-'],capture_output=True).stdout
        if len(g)!=4096 or max(g)-min(g)<60: bad.append(f'empty picture at {t} s')
    return f,bad
F=[f for f in sorted(glob.glob(H+'out/*/film.mp4')+glob.glob(H+'out/*/reel.mp4')) if done.get(f)!=[os.path.getmtime(f),[]]]
with ThreadPoolExecutor(2) as x:
    for f,b in x.map(one,F):
        done[f]=[os.path.getmtime(f),b]
        if b: print(f[len(H)+4:],b)
json.dump(done,open(J,'w')); print(len(F),'checked now,',sum(not v[1] for v in done.values()),'of',len(done),'fine')
