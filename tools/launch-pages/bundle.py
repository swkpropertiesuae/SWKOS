"""Uploads the file list and the four rule files as one asset; prints its hash."""
import json,base64,urllib.request
from blake3 import blake3
R=__import__('os').environ['LAUNCH_DIR']+'/'
d={'manifest':json.load(open(R+'gen/manifest.json')),'files':{f:open(R+'site/deploy/'+f).read() for f in ('_worker.js','_routes.json','_redirects','_headers')}}
b=json.dumps(d,separators=(',',':')).encode(); v=base64.b64encode(b); k=blake3(v+b'json').hexdigest()[:32]
q=urllib.request.Request('https://api.cloudflare.com/client/v4/pages/assets/upload',json.dumps([{'key':k,'value':v.decode(),'metadata':{'contentType':'application/json'},'base64':True}]).encode(),{'Content-Type':'application/json','Authorization':'Bearer '+open(R+'gen/jwt').read().strip()})
print(json.load(urllib.request.urlopen(q,timeout=60))['success'],k,len(b))
