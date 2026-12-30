"""Sentences shared by the page, the brochure and the deck, so all three say the same."""
import datetime as dt
CHECKED='30/12/2026'; TO='28/12/2026'; TODAY=dt.date(2026,12,30); TEL='055 155 4680'; WHO='Shabib Siraj'; MAIL='info@swkpropertiesuae.com'
ADDR='25th Floor, Al Saqr Business Tower, Sheikh Zayed Road, Dubai'
aed=lambda n:f'AED {n:,.0f}'
pct=lambda p:f'{p:g}%'
low=lambda s:s if s[:2].isupper() or s.startswith('24') else s[0].lower()+s[1:]
def join(L): L=list(L); return L[0] if len(L)==1 else ', '.join(L[:-1])+' and '+L[-1]
def tag(a): return f"{a['things']}{' by '+a['dev'] if a['dev'] else ''} in {a['area']}, Dubai."
def months(a):
    if not a['hand']: return 0
    y,m=int(a['hand']['iso'][:4]),int(a['hand']['iso'][5:7]); return max(0,(y-TODAY.year)*12+m-TODAY.month)
def span(n):
    y,m=divmod(n,12); p=[f'{y} year'+('s' if y>1 else '')] if y else []; p+= [f'{m} month'+('s' if m>1 else '')] if m else []; return ' and '.join(p)
def hand(a):
    h=a['hand']
    if h and h['src']=='register': return f"Handover is planned for {h['text']}."
    if h: return f"Handover is advertised for {h['text']}."
    return 'The handover date on the register has passed. Ask us for the new date.' if a['late'] else 'Ask us for the handover date.'
def handfact(a):
    h=a['hand']; n=months(a)
    if h: return h['text']+(f", in {span(n)}" if n and h['src']=='register' else ' (advertised)' if h['src']!='register' else '')
    return 'New date to be confirmed' if a['late'] else 'To be confirmed'
def say(a): return f"Buyers registered {a['sales']:,} off-plan sales here in the last 12 months."
PR=['Lagoon','Beach access','Infinity pool','Swimming pool','Wave pool','Lazy river','Padel court','Spa','Golf','Rooftop terrace','Cinema','Gym','Clubhouse','Tennis court','Co-working space','Parks and gardens','Children’s play area','Concierge','24-hour security']
def top(a,n=5): t=[x for _,v in a['amen'] for x in v]; return [x for x in PR if x in t][:n]
def art(x): return low(x) if x in('Beach access','Golf','Parks and gardens','24-hour security','Covered parking','Shops') else ('an ' if x[0] in 'AEIOU' else 'a ')+low(x)
def life(a):
    t=top(a); 
    if not t: return ''
    return f"{'The community has' if a['amenShared'] else 'The plans include'} {join(art(x) for x in t)}."
def intro(a): return ' '.join(x for x in(life(a),hand(a)) if x)
def planline(a): return ' / '.join(pct(s['p']).rstrip('%') for s in a['plan'])
def single(a):
    m=[s for s in a['plan'] if s['l'] in('During construction','Before handover')]; return m[0] if len(m)==1 else None
def altnote(a):
    if not a['planAlt']: return ''
    L=[x.split(' (')[0] for x in a['planAlt']]; return f"Other pages advertise {join(dict.fromkeys(L))}. We check the current plan with the developer before you book."
def priceNote(a): return f'The middle of registered sales in the 12 months to {TO}. A guide, not an offer.'
def picNote(a):
    if a['illus']: return 'Illustration, not the project'
    if a['family']: return f"Developer’s image of {a['family']}"
    return 'Developer’s image'
def disclaimer(a):
    s=[f"Sales and prices: Dubai Real Estate Data, based on Dubai Land Department open data to {TO}. Prices are the middle of registered sales, not an offer."]
    if a['plan']: s.append(f"Payment plan: advertised plan, checked {CHECKED}. Plans and prices can change without notice, so confirm both before you book.")
    s.append('Pictures are '+('illustrations and do not show the project.' if a['illus'] else 'the developer’s images. The finished building can be different.'))
    s.append('Drive times are by road in clear traffic'+('.' if a['geoOwn'] else ', from the middle of the area.')+' Map data © OpenStreetMap contributors.')
    return s
