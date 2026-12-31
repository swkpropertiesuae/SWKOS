"""SWK's own Trakheesi permits: writes the list to fill in, and reads it back.
permits.py list              makes SWK-permits.xlsx with one line for each project (keeps what is already filled in)
permits.py read              checks the list, writes permits.json and removes the films and posters that need the new number
permits.py test              checks the rules below"""
import sys,os,re,json,datetime as dt; from look import R,projects
F=R+'hw/SWK-permits.xlsx'; J=R+'hw/permits.json'; H=['Address on projects.swk.properties','Project','Developer','Area','SWK’s own permit number','QR code link of the permit','Valid until (DD/MM/YYYY)','Escrow account number']
def day(v): return v.date() if isinstance(v,dt.datetime) else v if isinstance(v,dt.date) else dt.datetime.strptime(str(v).strip(),'%d/%m/%Y').date()
def check(rows,today):
    """rows of the list to permits; a permit belongs to one project, needs an end date and may not have ended"""
    out,bad,seen={},[],{}
    for r in rows:
        s,no,url,end,esc=r[0],*[x if isinstance(x,(dt.date,dt.datetime)) else str(x).strip() if x not in(None,'') else '' for x in r[4:8]]
        if not no:
            if url or end or esc: bad.append(f'{s}: permit number missing')
            continue
        no=re.sub(r'\.0$','',no)
        if not re.fullmatch(r'[0-9A-Za-z/-]{4,30}',no): bad.append(f'{s}: "{no}" does not look like a permit number'); continue
        if no in seen: bad.append(f'{s}: permit {no} is already used for {seen[no]}; each project needs its own'); continue
        if url and not re.match(r'https://([a-z0-9-]+\.)+gov\.ae/',url): bad.append(f'{s}: the QR code link must be the government one (…gov.ae)'); continue
        try: e=day(end)
        except Exception: bad.append(f'{s}: end date missing or not DD/MM/YYYY'); continue
        if e<today: bad.append(f'{s}: permit {no} ended on {e:%d/%m/%Y}'); continue
        seen[no]=s; out[s]=dict(no=no,url=url,escrow=esc,end=e.isoformat())
    return out,bad
def test():
    T=dt.date(2027,1,1); row=lambda s,*v:[s,'','','',*v]; ok,bad=check([row('a','7112345678','https://trakheesi.dubailand.gov.ae/x','31/12/2027','1'),row('b','7112345678','','31/12/2027',None),row('c','7100000001','https://example.com/x','31/12/2027',''),row('d','7100000002','','31/12/2026',''),row('e',None,None,None,None),row('f',7100000003.0,'',dt.datetime(2027,6,1),''),row('g',None,'','31/12/2027','')],T)
    assert list(ok)==['a','f'] and ok['f']['no']=='7100000003' and [b[0] for b in bad]==['b','c','d','g'],(ok,bad); print('permit rules PASS')
if __name__=='__main__':
    w=sys.argv[1]
    if w=='test': test(); sys.exit()
    from openpyxl import Workbook,load_workbook; from openpyxl.styles import Font,PatternFill,Alignment
    old={r[0]:r for r in load_workbook(F).active.iter_rows(min_row=2,values_only=True)} if os.path.exists(F) else {}
    if w=='list':
        b=Workbook(); t=b.active; t.title='Permits'; t.append(H)
        for a in sorted(projects(),key=lambda a:((a['dev'] or 'zzz').lower(),a['title'].lower())): t.append([a['slug'],a['title'],a['dev'] or '',a['area'],*(old.get(a['slug'],[None]*8)[4:8])])
        for c in t[1]: c.font=Font(bold=True,color='0E2738'); c.fill=PatternFill('solid',fgColor='BFE4F9'); c.alignment=Alignment(wrap_text=True,vertical='center')
        for k,v in zip('ABCDEFGH',(38,40,30,30,26,44,20,26)): t.column_dimensions[k].width=v
        for r in t.iter_rows(min_row=2,min_col=5,max_col=8):
            for c in r: c.number_format='@'
        t.freeze_panes='C2'; t.auto_filter.ref=t.dimensions; b.save(F); print(t.max_row-1,'projects in',F)
    else:
        P,bad=check(list(old.values()),dt.date.today()); was=json.load(open(J)) if os.path.exists(J) else {}; new=[s for s in {*P,*was} if P.get(s)!=was.get(s)]; json.dump(P,open(J,'w'),ensure_ascii=False,indent=0)
        for s in new:
            for f in('film.mp4','reel.mp4','poster.jpg'):
                if os.path.exists(R+f'hw/out/{s}/{f}'): os.remove(R+f'hw/out/{s}/{f}')
        print(len(P),'permits ready,',len(new),'projects to draw again'); print('\n'.join(bad))
