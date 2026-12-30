"""Typical home layouts in metres. Rooms scale to the registered size of the home; furniture keeps its real size.
y runs from the entrance (0) to the balcony. Nothing here is a developer's plan: every picture says so."""
import math
SQFT = 10.7639

def studio():
    R = {'bath': (0, 0, 2.1, 2.35, 'tile'), 'kitchen': (2.1, 0, 4.7, 2.35, 'wood'), 'living': (0, 2.35, 4.7, 7.9, 'wood')}
    return dict(W=4.7, D=7.9, bal=[(0, 4.7, 1.5)], rooms=R, merge=[('kitchen', 'living')], labels={'bath': 'Bath', 'kitchen': 'Kitchen', 'living': 'Living and sleeping'},
        doors=[('bath', 'E', .30), ('entry', 2.1, 0, 4.7, 0, .28)],
        furn=[('bath3', 'bath'), ('kitchenL', 'kitchen', 'E'), ('wardrobe', 'living', 'S', .02, 1.9), ('bed', 'living', 'W', .60, 1.6), ('sofa', 'living', 'E', .74, 1.9), ('rug', 'living', .60, .74, 1.7, 2.2),
              ('coffee', 'living', .60, .74), ('tv', 'living', 'S', .52, 0), ('table2', 'living', .80, .17), ('plant', 'living', .93, .93), ('art', 'living', 'W', .60)])

def one():
    R = {'living': (0, 2.7, 4.8, 8.4, 'wood'), 'kitchen': (0, 0, 3.1, 2.7, 'wood'), 'entry': (3.1, 0, 4.8, 2.7, 'wood'), 'bed1': (4.8, 4.6, 8.4, 8.4, 'wood'),
         'dress': (4.8, 2.5, 6.1, 4.6, 'wood'), 'bath': (6.1, 2.0, 8.4, 4.6, 'tile'), 'powder': (4.8, 0, 6.1, 2.5, 'tile'), 'laundry': (6.1, 0, 8.4, 2.0, 'tile')}
    return dict(W=8.4, D=8.4, bal=[(0, 8.4, 1.6)], rooms=R, merge=[('kitchen', 'living'), ('entry', 'living'), ('entry', 'kitchen')], labels={'living': 'Living and dining', 'kitchen': 'Kitchen', 'entry': 'Entrance', 'bed1': 'Bedroom', 'dress': 'Dressing', 'bath': 'Bath', 'powder': 'Powder room', 'laundry': 'Laundry'},
        doors=[('entry', 3.1, 0, 4.8, 0, .5), ('bed1', 'S', .16), ('dress', 'E', .65), ('dress', 'W', .30), ('powder', 'W', .5), ('laundry', 'N', .3)],
        furn=[('kitchenL', 'kitchen', 'W'), ('dining4', 'living', .66, .17), ('sofaL', 'living', 'W', .66), ('rug', 'living', .40, .66, 2.3, 2.9), ('coffee', 'living', .45, .66), ('tv', 'living', 'E', .72, 1.9), ('arm', 'living', .52, .90, 200),
              ('bed', 'bed1', 'E', .50, 1.8), ('wardrobe', 'dress', 'S', .02, 1.2), ('bath3', 'bath'), ('wc', 'powder'), ('washer', 'laundry'), ('plant', 'living', .07, .94), ('plant', 'bed1', .08, .92), ('art', 'living', 'W', .66), ('art', 'bed1', 'E', .5)])

def two():
    R = {'living': (4.1, 3.0, 8.8, 9.2, 'wood'), 'kitchen': (4.1, 0, 6.9, 3.0, 'wood'), 'entry': (6.9, 0, 8.8, 3.0, 'wood'), 'bed1': (8.8, 5.0, 12.6, 9.2, 'wood'), 'dress': (8.8, 2.9, 10.2, 5.0, 'wood'),
         'bath': (10.2, 2.3, 12.6, 5.0, 'tile'), 'powder': (8.8, 0, 10.2, 2.9, 'tile'), 'laundry': (10.2, 0, 12.6, 2.3, 'tile'), 'bed2': (0, 5.1, 4.1, 9.2, 'wood'), 'bath2': (0, 2.7, 2.5, 5.1, 'tile'), 'hall': (2.5, 2.7, 4.1, 5.1, 'wood'), 'study': (0, 0, 4.1, 2.7, 'wood')}
    return dict(W=12.6, D=9.2, bal=[(0, 12.6, 1.7)], rooms=R, merge=[('kitchen', 'living'), ('entry', 'living'), ('entry', 'kitchen'), ('hall', 'living')], labels={'living': 'Living and dining', 'kitchen': 'Kitchen', 'entry': 'Entrance', 'bed1': 'Main bedroom', 'dress': 'Dressing', 'bath': 'Bath', 'powder': 'Powder room', 'laundry': 'Laundry', 'bed2': 'Bedroom 2', 'bath2': 'Bath 2', 'hall': '', 'study': 'Study'},
        doors=[('entry', 6.9, 0, 8.8, 0, .5), ('bed1', 'S', .16), ('dress', 'E', .65), ('dress', 'W', .4), ('powder', 'W', .6), ('laundry', 'N', .2), ('bed2', 'S', .80), ('bath2', 'E', .5), ('study', 'N', .80)],
        furn=[('kitchenL', 'kitchen', 'W'), ('dining6', 'living', .60, .16), ('sofaL', 'living', 'W', .68), ('rug', 'living', .42, .68, 2.4, 3.0), ('coffee', 'living', .48, .68), ('tv', 'living', 'E', .72, 2.0), ('arm', 'living', .55, .92, 200),
              ('bed', 'bed1', 'E', .50, 1.8), ('wardrobe', 'dress', 'S', .02, 1.3), ('bath4', 'bath'), ('wc', 'powder'), ('washer', 'laundry'), ('bed', 'bed2', 'W', .55, 1.6), ('wardrobe', 'bed2', 'S', .02, 2.2), ('bath3', 'bath2'), ('desk', 'study', 'W', .5),
              ('plant', 'living', .93, .95), ('plant', 'bed1', .08, .93), ('plant', 'bed2', .92, .93), ('art', 'living', 'W', .68), ('art', 'bed1', 'E', .5), ('art', 'bed2', 'W', .55)])

def three():
    R = {'living': (5.0, 4.2, 10.3, 11.2, 'wood'), 'kitchen': (5.0, 0, 8.2, 4.2, 'wood'), 'entry': (8.2, 0, 10.3, 4.2, 'wood'), 'bed1': (10.3, 6.3, 15.2, 11.2, 'wood'), 'dress': (10.3, 3.2, 12.4, 6.3, 'wood'), 'bath': (12.4, 3.2, 15.2, 6.3, 'tile'),
         'lobby': (10.3, 0, 12.2, 1.3, 'wood'), 'powder': (10.3, 1.3, 12.2, 3.2, 'tile'), 'maid': (12.2, 0, 15.2, 3.2, 'wood'), 'bed2': (0, 6.7, 5.0, 11.2, 'wood'), 'bath2': (0, 4.2, 3.2, 6.7, 'tile'), 'hall': (3.2, 4.2, 5.0, 6.7, 'wood'), 'bed3': (0, 0, 5.0, 4.2, 'wood')}
    return dict(W=15.2, D=11.2, bal=[(0, 15.2, 1.8)], rooms=R, merge=[('kitchen', 'living'), ('entry', 'living'), ('entry', 'kitchen'), ('hall', 'living'), ('lobby', 'entry')], labels={'living': 'Living and dining', 'kitchen': 'Kitchen', 'entry': 'Entrance', 'lobby': '', 'bed1': 'Main bedroom', 'dress': 'Dressing', 'bath': 'Bath', 'powder': 'Powder room', 'maid': 'Staff room', 'bed2': 'Bedroom 2', 'bath2': 'Bath 2', 'hall': '', 'bed3': 'Bedroom 3'},
        doors=[('entry', 8.2, 0, 10.3, 0, .5), ('bed1', 'S', .16), ('dress', 'E', .65), ('dress', 'W', .4), ('powder', 'W', .5), ('maid', 'W', .2), ('bed2', 'S', .82), ('bath2', 'E', .5), ('bed3', 'N', .82)],
        furn=[('kitchenI', 'kitchen', 'W'), ('dining6', 'living', .60, .14), ('sofaL', 'living', 'W', .66), ('rug', 'living', .42, .66, 2.8, 3.4), ('coffee', 'living', .46, .66), ('tv', 'living', 'E', .70, 2.2), ('arm', 'living', .52, .90, 200), ('arm', 'living', .70, .90, 160),
              ('bed', 'bed1', 'E', .50, 2.0), ('rug', 'bed1', .66, .50, 2.6, 3.0), ('arm', 'bed1', .22, .82, 130), ('wardrobe', 'dress', 'S', .02, 2.0), ('bath4', 'bath'), ('wc', 'powder'), ('bed', 'maid', 'E', .45, 1.0), ('bed', 'bed2', 'W', .55, 1.8), ('wardrobe', 'bed2', 'S', .02, 2.6), ('bath3', 'bath2'),
              ('bed', 'bed3', 'W', .50, 1.6), ('desk', 'bed3', 'E', .30), ('plant', 'living', .94, .95), ('plant', 'bed1', .07, .94), ('plant', 'bed2', .93, .94), ('art', 'living', 'W', .66), ('art', 'bed1', 'E', .5), ('art', 'bed2', 'W', .55), ('art', 'bed3', 'W', .5)])

def four():
    L = three(); R = dict(L['rooms'])
    for k in ('bed1', 'dress', 'bath', 'powder', 'maid'): R.pop(k)
    R.update({'hall2': (10.3, 5.0, 15.0, 6.3, 'wood'), 'bed4': (10.3, 6.3, 15.0, 11.2, 'wood'), 'powder': (10.3, 1.3, 12.2, 3.2, 'tile'), 'store': (10.3, 3.2, 12.2, 5.0, 'wood'), 'maid': (12.2, 0, 15.0, 2.6, 'wood'), 'bath4r': (12.2, 2.6, 15.0, 5.0, 'tile'),
              'bed1': (15.0, 5.0, 20.0, 11.2, 'wood'), 'dress': (15.0, 1.6, 17.2, 5.0, 'wood'), 'bath': (17.2, 1.6, 20.0, 5.0, 'tile'), 'laundry': (15.0, 0, 20.0, 1.6, 'tile')})
    lab = {**L['labels'], 'hall2': '', 'bed4': 'Bedroom 4', 'bath4r': 'Bath 3', 'store': 'Store', 'laundry': 'Laundry'}
    furn = [f for f in L['furn'] if f[1] in ('kitchen', 'living', 'bed2', 'bath2', 'bed3')] + [('bed', 'bed1', 'E', .55, 2.0), ('rug', 'bed1', .66, .55, 2.6, 3.0), ('arm', 'bed1', .22, .85, 130), ('wardrobe', 'dress', 'S', .02, 2.0), ('bath4', 'bath'), ('bath3', 'bath4r'), ('wc', 'powder'),
        ('bed', 'maid', 'E', .45, 1.0), ('bed', 'bed4', 'E', .55, 1.8), ('wardrobe', 'bed4', 'W', .45, 2.4), ('washer', 'laundry'), ('plant', 'bed1', .07, .95), ('plant', 'bed4', .08, .94), ('art', 'bed1', 'E', .55), ('art', 'bed4', 'E', .55)]
    return dict(W=20.0, D=11.2, bal=[(0, 20.0, 1.8)], rooms=R, merge=L['merge'] + [('hall2', 'living')], labels=lab,
        doors=[('entry', 8.2, 0, 10.3, 0, .5), ('powder', 'W', .5), ('store', 'N', .5), ('bath4r', 'N', .25), ('bed4', 'S', .2), ('bed1', 'W', .10), ('dress', 'N', .3), ('dress', 'E', .6), ('maid', 'W', .25), ('laundry', 'N', .15), ('bed2', 'S', .82), ('bath2', 'E', .5), ('bed3', 'N', .82)], furn=furn)

def house():
    g = {'living': (0, 6.6, 9.2, 12.4, 'wood'), 'kitchen': (0, 2.9, 4.5, 6.6, 'tile'), 'majlis': (0, 0, 4.5, 2.9, 'wood'), 'entry': (4.5, 0, 6.7, 6.6, 'wood'), 'maid': (6.7, 0, 9.2, 2.6, 'wood'), 'powder': (6.7, 2.6, 9.2, 4.4, 'tile'), 'stair': (6.7, 4.4, 9.2, 6.6, 'stair')}
    f = {'bed1': (0, 7.6, 5.4, 12.4, 'wood'), 'dress': (5.4, 9.8, 9.2, 12.4, 'wood'), 'bath': (5.4, 7.6, 9.2, 9.8, 'tile'), 'landing': (3.2, 4.6, 6.7, 7.6, 'wood'), 'stair2': (6.7, 4.6, 9.2, 7.6, 'stair'), 'bath2': (0, 4.6, 3.2, 7.6, 'tile'), 'bed2': (0, 0, 4.6, 4.6, 'wood'), 'bed3': (4.6, 0, 9.2, 4.6, 'wood')}
    G = 2.6; R = dict(g); R.update({k: (a + 9.2 + G, b, c + 9.2 + G, d, t) for k, (a, b, c, d, t) in f.items()})
    return dict(W=9.2 * 2 + G, D=12.4, bal=[(9.2 + G, 9.2 + G + 5.4, 1.5)], garden=(0, 9.2, 4.6), rooms=R, plates=[(0, 9.2), (9.2 + G, 18.4 + G)], merge=[('entry', 'living'), ('entry', 'stair'), ('landing', 'stair2')],
        labels={'living': 'Living and dining', 'kitchen': 'Kitchen', 'majlis': 'Family room', 'entry': 'Entrance', 'maid': 'Staff room', 'powder': 'Powder room', 'stair': 'Stairs', 'bed1': 'Main bedroom', 'dress': 'Dressing', 'bath': 'Bath', 'landing': 'Landing', 'stair2': 'Stairs', 'bath2': 'Bath 2', 'bed2': 'Bedroom 2', 'bed3': 'Bedroom 3'},
        doors=[('entry', 4.5, 0, 6.7, 0, .5), ('kitchen', 'E', .7), ('majlis', 'E', .5), ('maid', 'W', .5), ('powder', 'W', .5), ('bed1', 'S', .78), ('dress', 'W', .4), ('bath', 'N', .25), ('bath2', 'E', .6), ('bed2', 'N', .85), ('bed3', 'N', .2)],
        furn=[('kitchenI', 'kitchen', 'W'), ('dining8', 'living', .20, .36), ('sofaL', 'living', 'E', .60), ('rug', 'living', .70, .60, 2.8, 3.2), ('coffee', 'living', .68, .60), ('tv', 'living', 'S', .12, 0), ('arm', 'living', .50, .80, 220), ('sofa', 'majlis', 'W', .5, 2.0), ('rug', 'majlis', .45, .5, 2.0, 2.0), ('coffee', 'majlis', .50, .5),
              ('bed', 'maid', 'E', .5, 1.0), ('wc', 'powder'), ('bed', 'bed1', 'W', .55, 2.0), ('rug', 'bed1', .34, .55, 2.6, 3.0), ('arm', 'bed1', .80, .84, 220), ('wardrobe', 'dress', 'N', .05, 3.2), ('bath4', 'bath'), ('bath3', 'bath2'), ('bed', 'bed2', 'W', .5, 1.6), ('desk', 'bed2', 'E', .45), ('bed', 'bed3', 'E', .5, 1.6), ('desk', 'bed3', 'W', .4),
              ('plant', 'living', .95, .94), ('plant', 'landing', .1, .15), ('art', 'living', 'W', .3), ('art', 'bed1', 'W', .55), ('art', 'bed3', 'E', .5), ('art', 'majlis', 'W', .5)])

def office():
    R = {'open': (0, 3.2, 8.4, 9.2, 'wood'), 'reception': (0, 0, 5.4, 3.2, 'wood'), 'pantry': (5.4, 0, 8.4, 3.2, 'tile'), 'meeting': (8.4, 4.6, 12.6, 9.2, 'wood'), 'manager': (8.4, 0, 12.6, 4.6, 'wood')}
    return dict(W=12.6, D=9.2, bal=[], rooms=R, merge=[('reception', 'open')], labels={'open': 'Work area', 'reception': 'Reception', 'pantry': 'Pantry', 'meeting': 'Meeting room', 'manager': 'Private office'},
        doors=[('entry', 0, 0, 5.4, 0, .3), ('pantry', 'N', .5), ('meeting', 'W', .3), ('manager', 'W', .85)],
        furn=[('desks', 'open', .27, .47), ('desks', 'open', .74, .47), ('sofa', 'reception', 'E', .5, 1.9), ('coffee', 'reception', .62, .5), ('kitchenL', 'pantry', 'E'), ('dining8', 'meeting', .5, .5), ('desk', 'manager', 'E', .5), ('sofa', 'manager', 'S', .3, 1.8), ('plant', 'open', .04, .93), ('plant', 'open', .95, .93), ('plant', 'meeting', .92, .93), ('art', 'reception', 'W', .5)])

# type -> (layout, its size in sq ft including balcony and walls)
KINDS = {'studio': (studio, 476), '1': (one, 904), '2': (two, 1478), '3': (three, 2127), '4': (four, 2799), 'house': (house, 2543), 'office': (office, 1248)}
def scaled(kind, sqft):
    f, base = KINDS[kind]; L = f(); s = max(.86, min(1.42, math.sqrt((sqft or base) / base)))
    sc = lambda t: tuple(round(v * s, 3) if isinstance(v, (int, float)) else v for v in t)
    L['rooms'] = {k: sc(v) for k, v in L['rooms'].items()}
    L['doors'] = [d if len(d) == 3 else (d[0], *(round(v * s, 3) for v in d[1:5]), d[5]) for d in L['doors']]
    L['bal'] = [(round(a * s, 3), round(b * s, 3), round(d * min(s, 1.15), 3)) for a, b, d in L['bal']]
    if 'garden' in L: a, b, d = L['garden']; L['garden'] = (a * s, b * s, d)
    if 'plates' in L: L['plates'] = [sc(p) for p in L['plates']]
    L['W'] *= s; L['D'] *= s; L['s'] = s
    return L

def walls(L):
    """Every wall as (axis, fixed coordinate, from, to, outside, [openings]); an opening is (from, to, kind)."""
    R, eps = L['rooms'], 1e-3; mg = {frozenset(m) for m in L['merge']}
    at = lambda x, y: next((k for k, (a, b, c, d, _) in R.items() if a < x < c and b < y < d), None)
    out = []
    for ax in ('h', 'v'):
        lines = sorted({round(v[i], 3) for v in R.values() for i in ((1, 3) if ax == 'h' else (0, 2))}); cuts = sorted({round(v[i], 3) for v in R.values() for i in ((0, 2) if ax == 'h' else (1, 3))})
        for f in lines:
            run = None
            for a, b in zip(cuts, cuts[1:]):
                m = (a + b) / 2; p, q = (at(m, f - eps), at(m, f + eps)) if ax == 'h' else (at(f - eps, m), at(f + eps, m))
                if p == q or frozenset((p, q)) in mg or b - a < eps: run = None; continue
                o = p is None or q is None
                if run and run[4] == o and run[3] == a: run[3] = b
                else: run = [ax, f, a, b, o, []]; out.append(run)
    def cut(ax, f, m, w, kind):
        for W in out:
            if W[0] == ax and abs(W[1] - f) < .02 and W[2] - .02 <= m <= W[3] + .02:
                a, b = max(W[2] + .12, m - w / 2), min(W[3] - .12, m + w / 2); W[5].append((a, b, kind)); return
        raise SystemExit(f'no wall for a door at {ax} {f} {m}')
    for d in L['doors']:
        if len(d) == 6: cut('h', d[2], d[1] + (d[3] - d[1]) * d[5], 1.05, 'entry'); continue
        a, b, c, e, _ = R[d[0]]; s = d[1]
        if s in 'NS': cut('h', e if s == 'N' else b, a + (c - a) * d[2], .85, 'door')
        else: cut('v', c if s == 'E' else a, b + (e - b) * d[2], .85, 'door')
    for k, (a, b, c, d, t) in R.items():
        if t == 'wood' and c - a > 2.4 and k not in ('hall', 'entry', 'maid', 'hall2', 'dress', 'reception') and at((a + c) / 2, d + .05) is None:
            cut('h', d, (a + c) / 2, (c - a) - .7, 'glass')
    if L.get('plates') or L['W'] / L['s'] > 12:
        for k in ('bed3', 'study', 'majlis', 'manager', 'bed2'):
            if k in R and at((R[k][0] + R[k][2]) / 2, R[k][1] - .05) is None: cut('h', R[k][1], (R[k][0] + R[k][2]) / 2, 1.8, 'window')
    return out
if __name__ == '__main__':
    for k in KINDS:
        for a in (None, 200, 9000):
            L = scaled(k, a); R = L['rooms']; area = sum((c - a) * (d - b) for a, b, c, d, _ in R.values()); n = len(walls(L))
            box = sum((b - a) * L['D'] for a, b in L['plates']) if 'plates' in L else L['W'] * L['D']
            assert abs(area - box) < .3, (k, area, box)
            print(k, round(L['s'], 2), round((area + sum((b - a) * d for a, b, d in L['bal'])) * SQFT), 'sq ft', n, 'walls')
