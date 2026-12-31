"""SWK-offplan-links.xlsx: every link, plus what to confirm before sending."""
import json,sys
R=__import__('os').environ['LAUNCH_DIR']+'/'; sys.path.insert(0,R+'gen')
from words import *; import page as PG; from openpyxl import Workbook; from openpyxl.styles import Font,PatternFill,Alignment; from openpyxl.utils import get_column_letter as L
A=json.load(open(R+'gen/data.json')); W=Workbook(); s=W.active; s.title='Links'
H=['Project','Developer','Area','Type','Page','Film','Reel','Brochure','Presentation','Payment plan PDF','Payment plan','Handover','Lowest price AED','What the price is','Sales, last 12 months','Check before you send','Plan source']; s.append(H)
for a in A:
    u=PG.BASE+a['slug']+'/'; P=a.get('units') or a['prices']; lo=min((p['price'] for p in P),default=a['start'] or None); w='price list' if a.get('units') else 'typical registered price' if isreg(a) else 'advertised start price' if P else 'advertised start price' if a['start'] else 'no price yet'; c=[]
    if a['planAlt']: c.append('Other pages show another payment plan: '+'; '.join(a['planAlt']))
    if not a['plan']: c.append('No payment plan found')
    if a['illus']: c.append('No own pictures found, uses illustrations')
    if a['family']: c.append('Pictures show '+a['family'])
    if not a['hand']: c.append('Handover date '+('on the register has passed' if a['late'] else 'not found'))
    elif a['hand']['src']=='advertised': c.append('Handover date is from adverts, not the register')
    if not a.get('units') and not isreg(a): c.append('Too few sales for a fair price')
    if not a['geoOwn']: c.append('Drive times are from the middle of the area')
    ps=a['planSrc']; ps=ps if isinstance(ps,str) else ', '.join(map(str,ps or []))
    s.append([a['name'],a['dev'],a['area'],a['things'],u,u+'film.mp4',u+'reel.mp4',u+'brochure.pdf',u+'presentation.pptx',u+'payment-plan.pdf' if a['plan'] else '',planline(a),handfact(a),lo,w,a['sales'],'. '.join(c),ps])
for c in s[1]: c.font=Font(bold=True,color='FFFFFF'); c.fill=PatternFill('solid',fgColor='2F5F8F'); c.alignment=Alignment(vertical='center',wrap_text=True)
for i,w in enumerate([32,24,24,20,46,12,12,12,14,16,18,28,16,22,14,60,30],1): s.column_dimensions[L(i)].width=w
for r in s.iter_rows(min_row=2):
    for j in range(4,10):
        if r[j].value: r[j].hyperlink=r[j].value; r[j].value=r[j].value if j==4 else 'Open'; r[j].font=Font(color='0A5F92',underline='single')
    r[12].number_format='#,##0'; r[15].alignment=Alignment(wrap_text=True,vertical='top')
s.freeze_panes='B2'; s.auto_filter.ref=s.dimensions; W.save(R+'SWK-offplan-links.xlsx')
C=lambda f:sum(1 for a in A if f(a)); print(len(A),'conflict',C(lambda a:a['planAlt']),'noplan',C(lambda a:not a['plan']),'noprice',C(lambda a:not(a.get('units') or a['prices'])),'nohand',C(lambda a:not a['hand']),'adv hand',C(lambda a:a['hand'] and a['hand']['src']!='register'),'area pins',C(lambda a:not a['geoOwn'])); print([c.value for c in s[2]][:5],s['Q2'].value)
