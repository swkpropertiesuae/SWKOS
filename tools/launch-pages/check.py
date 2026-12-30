import re,os,glob,html,collections,urllib.parse
P='pub/'; miss=collections.Counter(); ph=collections.Counter(); bad=[]; n=0
for f in glob.glob(P+'*/index.html')+[P+'index.html',P+'404.html']:
    t=html.unescape(open(f).read()).replace('\\"','"').replace('\\u0026','&'); n+=1
    for u in set(re.findall(r'["\'(= ,](/[\w][\w./\-%]*\.(?:webp|jpg|png|svg|mp4|pdf|pptx|js|css|woff2|ico|txt))',t)):
        if not os.path.exists(P+urllib.parse.unquote(u[1:])): miss[u]+=1
    for x in re.findall(r'(?:\+|wa\.me/|tel:\+?)\d[\d ]{8,14}\d|\b05\d[ \d]{8,10}\b',t): ph[re.sub(r'\D','',x)]+=1
    if 'Shabib Siraj' not in t and 'index.html' in f and f!=P+'index.html': bad.append(f)
print(n,'pages; missing',len(miss),miss.most_common(12)); print(ph.most_common(8)); print('no contact name',bad[:5])
