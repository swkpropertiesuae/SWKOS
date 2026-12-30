"""Renders cut-open 3D homes: render.py kind:sqft:out.png ... [--fast]"""
import bpy, sys, math, random, json, os, time
from mathutils import Vector
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import layouts
FAST = '--fast' in sys.argv; H = 2.35; M = {}
def srgb(h): return tuple(((c / 12.92) if c <= .04045 else ((c + .055) / 1.055) ** 2.4) for c in (int(h[i:i + 2], 16) / 255 for i in (1, 3, 5))) + (1,)
def mat(n, col, rough=.6, metal=0, **k):
    if n in M: return M[n]
    m = bpy.data.materials.new(n); m.use_nodes = True; b = m.node_tree.nodes['Principled BSDF']; b.inputs['Base Color'].default_value = srgb(col); b.inputs['Roughness'].default_value = rough; b.inputs['Metallic'].default_value = metal
    nt = m.node_tree; N = nt.nodes; Lk = nt.links
    if k.get('glass'): b.inputs['Transmission Weight'].default_value = 1; b.inputs['IOR'].default_value = 1.02; b.inputs['Alpha'].default_value = .35
    if k.get('emit'): b.inputs['Emission Color'].default_value = srgb(col); b.inputs['Emission Strength'].default_value = k['emit']
    if k.get('sheen'): b.inputs['Sheen Weight'].default_value = .4
    if k.get('planks') or k.get('tiles'):
        g = N.new('ShaderNodeNewGeometry'); mp = N.new('ShaderNodeMapping'); Lk.new(g.outputs['Position'], mp.inputs['Vector'])
        br = N.new('ShaderNodeTexBrick'); Lk.new(mp.outputs['Vector'], br.inputs['Vector']); c1, c2, mo = k.get('planks') or k['tiles']
        br.inputs['Color1'].default_value = srgb(c1); br.inputs['Color2'].default_value = srgb(c2); br.inputs['Mortar'].default_value = srgb(mo); br.inputs['Scale'].default_value = 1
        if k.get('planks'):
            mp.inputs['Rotation'].default_value[2] = math.pi / 2; br.inputs['Brick Width'].default_value = 1.5; br.inputs['Row Height'].default_value = .19; br.inputs['Mortar Size'].default_value = .0025; br.offset = .37
            no = N.new('ShaderNodeTexNoise'); mp2 = N.new('ShaderNodeMapping'); mp2.inputs['Scale'].default_value = (22, 1.2, 1); Lk.new(g.outputs['Position'], mp2.inputs['Vector']); Lk.new(mp2.outputs['Vector'], no.inputs['Vector']); no.inputs['Scale'].default_value = 1.6; no.inputs['Detail'].default_value = 5
            mx = N.new('ShaderNodeMixRGB'); mx.blend_type = 'MULTIPLY'; mx.inputs['Fac'].default_value = .28; Lk.new(br.outputs['Color'], mx.inputs['Color1']); Lk.new(no.outputs['Fac'], mx.inputs['Color2']); Lk.new(mx.outputs['Color'], b.inputs['Base Color'])
        else:
            br.inputs['Brick Width'].default_value = .6; br.inputs['Row Height'].default_value = .6; br.inputs['Mortar Size'].default_value = .006; br.offset = 0; Lk.new(br.outputs['Color'], b.inputs['Base Color'])
    if k.get('noise'):
        no = N.new('ShaderNodeTexNoise'); no.inputs['Scale'].default_value = k['noise']; no.inputs['Detail'].default_value = 6; bu = N.new('ShaderNodeBump'); bu.inputs['Strength'].default_value = k.get('bump', .25); Lk.new(no.outputs['Fac'], bu.inputs['Height']); Lk.new(bu.outputs['Normal'], b.inputs['Normal'])
    M[n] = m; return m
def mats():
    M.clear()
    mat('wall', '#F7F5F1', .85); mat('top', '#FFFFFF', .8); mat('floor', '#D9C3A3', .42, planks=('#DCC7A8', '#CDB48F', '#A88F6C')); mat('tile', '#E9E6E0', .25, tiles=('#EDEAE4', '#E6E2DB', '#CFCAC1')); mat('deck', '#BFA98A', .6, planks=('#C9B596', '#B9A281', '#8E7857'))
    mat('walnut', '#7A5A3E', .4, noise=6, bump=.05); mat('oak', '#B9946A', .45); mat('cream', '#F1ECE3', .95, sheen=1, noise=160, bump=.12); mat('linen', '#FBFAF7', .95, sheen=1, noise=120, bump=.1); mat('rug', '#E7E0D3', 1, noise=220, bump=.5); mat('stone', '#EFECE6', .2); mat('dark', '#26313C', .35); mat('black', '#11161C', .25)
    mat('navy', '#2F5F8F', .9, sheen=1, noise=150, bump=.12); mat('sky', '#9CCDEB', .9, sheen=1); mat('art', '#1C75AB', .5, noise=5, bump=.9); mat('brass', '#C9A56A', .25, 1); mat('steel', '#C9CED3', .25, 1); mat('white', '#FFFFFF', .15); mat('glass', '#EAF6FC', .02, glass=1); mat('mirror', '#DDE8EE', .04, 1)
    mat('leaf', '#4F7A46', .7, noise=14, bump=.6); mat('leaf2', '#6E9458', .7); mat('pot', '#D9D2C6', .7); mat('grass', '#8FB26E', 1, noise=90, bump=1); mat('lamp', '#FFE2B0', .5, emit=5); mat('ground', '#EDF3F8', .95); mat('curtain', '#FBF8F2', .95, noise=30, bump=.2)
F2 = []
def box(x, y, z, w, d, h, m, bev=0, rot=0, name='b', foot=None):
    """x, y is the centre, z the underside."""
    me = bpy.data.meshes.new(name); a, b, c = w / 2, d / 2, h
    me.from_pydata([(-a, -b, 0), (a, -b, 0), (a, b, 0), (-a, b, 0), (-a, -b, c), (a, -b, c), (a, b, c), (-a, b, c)], [], [(0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)])
    o = bpy.data.objects.new(name, me); bpy.context.collection.objects.link(o); o.location = (x, y, z); o.rotation_euler[2] = rot; me.materials.append(M[m])
    if bev:
        v = o.modifiers.new('b', 'BEVEL'); v.width = min(bev, w * .49, d * .49, h * .49); v.segments = 5
        for p in me.polygons: p.use_smooth = True
    if foot: F2.append((foot, x, y, w, d, rot))
    return o
def cyl(x, y, z, r, h, m, seg=40, bev=0, r2=None):
    me = bpy.data.meshes.new('c'); r2 = r if r2 is None else r2; V = [(math.cos(t) * q, math.sin(t) * q, zz) for q, zz in ((r, 0), (r2, h)) for t in (i / seg * math.tau for i in range(seg))]
    me.from_pydata(V, [], [tuple(range(seg))[::-1], tuple(range(seg, 2 * seg))] + [(i, (i + 1) % seg, seg + (i + 1) % seg, seg + i) for i in range(seg)])
    o = bpy.data.objects.new('c', me); bpy.context.collection.objects.link(o); o.location = (x, y, z); me.materials.append(M[m])
    for p in me.polygons[2:]: p.use_smooth = True
    if bev: v = o.modifiers.new('b', 'BEVEL'); v.width = bev; v.segments = 4; v.limit_method = 'ANGLE'
    return o
def ball(x, y, z, r, m, sq=1):
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=3, radius=r, location=(x, y, z)); o = bpy.context.object; o.scale[2] = sq; o.data.materials.append(M[m])
    for p in o.data.polygons: p.use_smooth = True
    return o
class At:
    """A place against a wall: u runs along the wall, v comes off it into the room."""
    def __init__(s, r, side, f, gap=.02):
        a, b, c, d, _ = r; g = .11 + gap
        s.o, s.u, s.v, s.rot, s.len = {'W': ((a + g, b + (d - b) * f), (0, 1), (1, 0), -math.pi / 2, d - b), 'E': ((c - g, b + (d - b) * f), (0, -1), (-1, 0), math.pi / 2, d - b), 'S': ((a + (c - a) * f, b + g), (-1, 0), (0, 1), 0, c - a), 'N': ((a + (c - a) * f, d - g), (1, 0), (0, -1), math.pi, c - a)}[side]
    def p(s, u, v): return s.o[0] + s.u[0] * u + s.v[0] * v, s.o[1] + s.u[1] * u + s.v[1] * v
    def box(s, u, v, z, w, d, h, m, bev=0, foot=None): x, y = s.p(u, v); return box(x, y, z, w, d, h, m, bev, s.rot, foot=foot)
def chair(x, y, a, m='cream'):
    c, s = math.cos(a), math.sin(a); box(x, y, .40, .46, .46, .09, m, .04, a, foot='seat'); box(x - s * .21 * -1, y + c * .21 * -1, .46, .44, .06, .40, m, .03, a)
    for i in (-1, 1):
        for j in (-1, 1): box(x + c * i * .19 - s * j * .19, y + s * i * .19 + c * j * .19, 0, .035, .035, .42, 'walnut', 0, a)
def plant(x, y, k=1.0):
    r = random.Random(round(x * 100 + y)); cyl(x, y, 0, .15 * k, .36 * k, 'pot', r2=.20 * k); F2.append(('plant', x, y, .5 * k, .5 * k, 0)); cyl(x, y, .3 * k, .022, .5 * k, 'walnut')
    for i in range(20):
        t, h, q = r.random() * math.tau, r.uniform(.62, 1.3) * k, r.uniform(.05, .25) * k; ball(x + math.cos(t) * q, y + math.sin(t) * q, h, r.uniform(.07, .14) * k, r.choice(('leaf', 'leaf', 'leaf2')), r.uniform(.6, 1))
def furnish(L):
    R = L['rooms']
    for f in L['furn']:
        k, r, a = f[0], R[f[1]], f[2:]; w, d = r[2] - r[0], r[3] - r[1]; P = lambda u, v: (r[0] + w * u, r[1] + d * v)
        if k in ('bed',):
            A = At(r, a[0], a[1]); bw = min(a[2], (w if a[0] in 'NS' else d) - .5); A.box(0, .05, 0, bw + (1.2 if bw > 1.3 else .2), .06, 1.15, 'oak', .02); A.box(0, 1.08, .06, bw + .08, 2.06, .24, 'walnut', .03, foot='bed'); A.box(0, 1.08, .28, bw, 2.0, .24, 'linen', .09); A.box(0, 1.42, .46, bw + .06, 1.32, .10, 'cream', .05); A.box(0, 1.72, .53, bw + .1, .55, .05, 'navy', .025)
            n = 2 if bw > 1.3 else 1
            for i in range(n):
                u = (i - (n - 1) / 2) * bw / n; A.box(u, .34, .52, bw / n - .12, .42, .16, 'linen', .08, foot='pillow'); 
                if bw > 1.3: A.box(u * .8, .62, .54, .42, .22, .20, 'sky', .08)
            if bw > 1.3:
                for i in (-1, 1): u = i * (bw / 2 + .30); A.box(u, .26, 0, .44, .40, .46, 'walnut', .02, foot='box'); x, y = A.p(u, .26); cyl(x, y, .46, .05, .16, 'brass'); cyl(x, y, .60, .13, .20, 'lamp', r2=.09)
        elif k == 'sofa':
            A = At(r, a[0], a[1]); s = a[2]; A.box(0, .46, .10, s, .90, .30, 'cream', .09, foot='sofa'); A.box(0, .14, .30, s, .26, .48, 'cream', .10)
            for i in (-1, 1): A.box(i * (s / 2 - .10), .46, .22, .20, .88, .38, 'cream', .08); A.box(i * (s / 2 - .45), .34, .42, .42, .18, .36, 'navy' if i < 0 else 'sky', .08)
            n = 2 if s > 1.7 else 1
            for i in range(n): A.box((i - (n - 1) / 2) * (s - .4) / n, .54, .38, (s - .4) / n - .02, .72, .14, 'cream', .05)
        elif k == 'sofaL':
            A = At(r, a[0], a[1]); s = min(3.0, max(2.3, d * .46)); A.box(0, .48, .10, s, .94, .30, 'cream', .09, foot='sofa'); A.box(0, .14, .30, s, .26, .48, 'cream', .10); A.box(s / 2 - .46, 1.35, .10, .92, 1.0, .30, 'cream', .09, foot='sofa'); A.box(s / 2 - .46, 1.12, .38, .86, 1.44, .14, 'cream', .05); A.box(-s / 2 + .10, .48, .22, .20, .92, .38, 'cream', .08)
            for i in range(2): A.box(-s / 2 + .22 + (s - 1.14) / 4 * (2 * i + 1), .58, .38, (s - 1.14) / 2 - .02, .74, .14, 'cream', .05)
            for u, m in ((-s / 2 + .45, 'navy'), (-s / 2 + .85, 'sky'), (s / 2 - .4, 'navy')): A.box(u, .36, .46, .44, .18, .38, m, .08)
        elif k == 'arm': x, y = P(a[0], a[1]); t = math.radians(a[2]); cyl(x, y, .14, .37, .28, 'cream', bev=.08); F2.append(('round', x, y, .74, .74, 0)); c, s = math.cos(t), math.sin(t); [cyl(x + math.cos(t + q) * .30, y + math.sin(t + q) * .30, .3, .13, .36, 'cream', bev=.06) for q in (-1.1, -.75, -.38, 0, .38, .75, 1.1)]
        elif k == 'rug': x, y = P(a[0], a[1]); box(x, y, .004, min(a[2], w - .3), min(a[3], d - .3), .018, 'rug', .008, foot='rug')
        elif k == 'coffee': x, y = P(a[0], a[1]); cyl(x, y, .02, .42, .30, 'stone', bev=.04); cyl(x + .36, y - .34, .02, .26, .40, 'walnut', bev=.03); F2.append(('round', x, y, .84, .84, 0)); cyl(x + .05, y, .32, .09, .14, 'sky', r2=.05); box(x - .16, y + .08, .32, .26, .18, .04, 'white', .005, .4)
        elif k == 'tv':
            A = At(r, a[0], a[1]); s = a[2] or 1.5; A.box(0, .20, .12, s, .36, .34, 'walnut', .02, foot='box'); A.box(0, .06, .62, min(1.45, s - .2), .05, .80, 'black', .01); A.box(-s / 2 + .2, .2, .46, .12, .12, .22, 'sky', .04)
        elif k.startswith('dining') or k in ('table2', 'table4'):
            n = int(k[-1]); x, y = P(a[0], a[1]); tw = {2: .75, 4: 1.35, 6: 1.75, 8: 2.3}[n]; td = .75 if n == 2 else .95
            if n == 2: cyl(x, y, .70, .40, .04, 'stone', bev=.01); cyl(x, y, 0, .05, .70, 'brass'); cyl(x, y, 0, .22, .03, 'brass'); F2.append(('round', x, y, .8, .8, 0)); chair(x, y + .55, math.pi); chair(x, y - .55, 0)
            else:
                box(x, y, .70, tw, td, .05, 'walnut', .02, foot='table'); [box(x + i * tw * .3, y, 0, .08, td * .6, .70, 'walnut', .01) for i in (-1, 1)]; cyl(x, y, .75, .10, .16, 'white', r2=.06); m = n // 2 
                for i in range(m): u = (i - (m - 1) / 2) * tw / m; chair(x + u, y + td / 2 + .18, math.pi); chair(x + u, y - td / 2 - .18, 0)
        elif k in ('kitchenL', 'kitchenI'):
            s = a[0]; A = At(r, s, .5); n = A.len - .3
            def run(A, n, hob):
                A.box(0, .31, 0, n, .60, .86, 'walnut', .01, foot='counter'); A.box(0, .32, .86, n + .01, .64, .05, 'stone', .008)
                for i in range(1, int(n / .6)): A.box(-n / 2 + i * .6, .615, .04, .008, .006, .78, 'black')
                if hob: A.box(n * .12, .32, .905, .60, .50, .015, 'black', .004); A.box(-n * .30, .32, .86, .55, .40, .055, 'steel', .01); x, y = A.p(-n * .30, .10); cyl(x, y, .9, .015, .28, 'steel')
                else: A.box(0, .3, .9, .3, .22, .12, 'sky', .05)
            run(A, n, True); T = At(r, s, .5); T.box((n / 2 - .34) * (1 if s == 'W' else -1) * -1, .33, 0, .66, .64, 2.05, 'dark', .015, foot='box')
            B = At(r, 'S', .5) ; m = min(2.2, w - (1.0 if f[1] == 'pantry' else 1.5)) if k == 'kitchenL' and w > 2.9 else 0
            if m > .8: x0 = r[0] + .13 + .66 + m / 2 if s == 'W' else r[2] - .13 - .66 - m / 2; y0 = r[1] + .13 + .30; box(x0, y0, 0, m, .60, .86, 'walnut', .01, foot='counter'); box(x0, y0, .86, m + .01, .64, .05, 'stone', .008); cyl(x0, y0, .91, .10, .16, 'sky', r2=.07); box(x0 + m * .3, y0, .91, .34, .24, .03, 'oak', .01)
            if k == 'kitchenI': x, y = P(.66, .52); q = min(2.0, d * .5); box(x, y, 0, .90, q, .86, 'walnut', .01, foot='counter'); box(x, y, .86, 1.02, q + .12, .06, 'stone', .01); [(cyl(x + .72, y + u, .62, .19, .07, 'cream', bev=.03), cyl(x + .72, y + u, 0, .025, .62, 'brass'), cyl(x + .72, y + u, 0, .16, .02, 'brass')) for u in (-q * .3, 0, q * .3)]; cyl(x, y, .92, .15, .08, 'sky', r2=.20)
        elif k in ('bath3', 'bath4', 'wc'):
            tall = d >= w; side = 'W' if f[1] in ('bath2',) else 'E'
            if k == 'wc': A = At(r, 'S', .5); B = At(r, 'E', .62)
            else: A = At(r, 'S', .30 if side == 'E' else .70); B = At(r, side, .52)
            if k == 'wc':
                B.box(0, .24, .42, min(.9, d * .4), .46, .16, 'stone', .02, foot='counter'); x, y = B.p(0, .24); cyl(x, y, .58, .17, .10, 'white', r2=.20, bev=.01); B.box(0, .03, .95, .6, .03, .9, 'mirror', .01)
            else:
                vw = min(1.5 if k == 'bath4' else .95, d * .36); B.box(0, .26, .36, vw, .50, .34, 'walnut', .02); B.box(0, .27, .70, vw + .02, .52, .05, 'stone', .008, foot='counter'); B.box(0, .03, 1.0, vw, .03, .95, 'mirror', .01)
                for u in ((-vw / 4, vw / 4) if k == 'bath4' else (0,)): x, y = B.p(u, .28); cyl(x, y, .75, .17, .10, 'white', r2=.20, bev=.01)
                S = At(r, 'N', .5); sw = min(1.5, w * .55); sd = .95; cx = r[0] + .13 + sw / 2 if side == 'E' else r[2] - .13 - sw / 2; cy = r[3] - .13 - sd / 2
                if f[1] == 'bath' and L['rooms'].get('dress') and any(q[0] == 'bath' for q in L['doors']): cx = r[2] - .13 - sw / 2
                box(cx, cy, .0, sw, sd, .04, 'stone', .01, foot='shower'); box(cx, cy - sd / 2, .04, sw, .02, 1.95, 'glass'); x = cx + (sw / 2 - .1) * (-1 if side == 'E' else 1); cyl(x, cy, 1.95, .13, .02, 'brass'); cyl(x, cy + .2, .9, .012, 1.05, 'brass')
                if k == 'bath4': x, y = r[0] + .13 + .42, r[1] + .13 + .85; o = box(x, y, 0, .78, 1.6, .56, 'white', .26, foot='tub'); box(x, y, .50, .58, 1.36, .07, 'sky', .03)
            if not (k == 'bath4'): x, y = A.p(0, .36); box(x, y, .12, .38, .52, .30, 'white', .13, A.rot, foot='wc'); A.box(0, .10, .1, .40, .16, .80, 'white', .04)
            else: x, y = B.p((-1 if side == 'E' else 1) * -d * .30, .34); box(x, y, .12, .38, .52, .30, 'white', .13, B.rot, foot='wc'); B.box((-1 if side == 'E' else 1) * -d * .30, .09, .1, .40, .16, .80, 'white', .04)
        elif k == 'wardrobe':
            A = At(r, a[0], .5); n = min(a[2], A.len - .3); A = At(r, a[0], (.13 + n / 2 + .05) / A.len if a[1] < .1 else a[1]); A.box(0, .29, 0, n, .56, 2.2, 'oak', .01, foot='wardrobe')
            for i in range(1, max(2, round(n / .55))): A.box(-n / 2 + i * n / max(2, round(n / .55)), .575, .05, .01, .006, 2.1, 'black')
        elif k == 'washer':
            A = At(r, 'E', .5); A.box(0, .32, 0, .62, .60, .88, 'white', .03, foot='box'); x, y = A.p(0, .63); A.box(0, .625, .30, .34, .02, .34, 'dark', .15); A.box(0, .32, .88, .8, .62, .04, 'stone', .008)
        elif k == 'desk':
            A = At(r, a[0], a[1]); s = min(1.5, A.len * .5); A.box(0, .33, .70, s, .62, .05, 'oak', .01, foot='table'); [A.box(i * (s / 2 - .05), .33, 0, .05, .56, .70, 'brass', .01) for i in (-1, 1)]; A.box(0, .16, .84, .62, .03, .36, 'black', .01); x, y = A.p(0, .92); chair(x, y, A.rot, 'navy'); 
        elif k == 'desks':
            x, y = P(a[0], a[1])
            for j in range(-1, 2):
                q = y + j * 1.72 * L['s']; box(x, q, .70, 2.9, 1.36, .04, 'oak', .01, foot='table'); box(x, q, .74, 2.9, .03, .34, 'sky', .01); [box(x + i * 1.35, q, 0, .06, 1.2, .70, 'steel', .01) for i in (-1, 1)]
                for i in (-.72, .72): box(x + i, q + .28, .86, .6, .03, .34, 'black', .01); box(x + i, q - .28, .86, .6, .03, .34, 'black', .01); chair(x + i, q + .95, math.pi, 'navy'); chair(x + i, q - .95, 0, 'navy')
        elif k == 'plant': x, y = P(a[0], a[1]); plant(max(r[0] + .4, min(r[2] - .4, x)), max(r[1] + .4, min(r[3] - .4, y)))
        elif k == 'art': A = At(r, a[0], a[1], -.01); A.box(0, .02, 1.25, 1.25, .05, .85, 'art', .01)
def shell(L):
    for k, (a, b, c, d, t) in L['rooms'].items(): box((a + c) / 2, (b + d) / 2, -.02, c - a, d - b, .02, 'tile' if t == 'tile' else 'floor')
    P = L.get('plates') or [(0, L['W'])]
    for a, b in P: box((a + b) / 2, L['D'] / 2, -.24, b - a + .22, L['D'] + .22, .22, 'top', .02)
    for ax, f, a, b, o, ops in layouts.walls(L):
        t = .22 if o else .12
        def seg(p, q, z0, z1, m='wall', th=t):
            if q - p < .02 or z1 <= z0: return
            ln = q - p + (t if m == 'wall' and p == a and q == b else 0); cx = (p + q) / 2; box(*((cx, f) if ax == 'h' else (f, cx)), z0, *((ln, th) if ax == 'h' else (th, ln)), z1 - z0, m)
        def cap(p, q): cx = (p + q) / 2; ln = q - p + t; box(*((cx, f) if ax == 'h' else (f, cx)), H - .01, *((ln, t + .006) if ax == 'h' else (t + .006, ln)), .022 if ax == 'h' else .026, 'top')
        ops = sorted(ops); t = t if ax == 'h' else t - .006; p = a - t / 2 + (.004 if ax == 'v' else 0)
        for s, e, kind in ops:
            seg(p, s, 0, H); p = e; m = (s + e) / 2; at = lambda q, v=0: ((q, f + v) if ax == 'h' else (f + v, q)); sz = lambda l, th: ((l, th) if ax == 'h' else (th, l))
            if kind == 'glass':
                box(*at(m), 0, *sz(e - s, .10), .05, 'dark'); box(*at(m), H - .06, *sz(e - s, .10), .06, 'dark'); n = max(2, round((e - s) / 1.3))
                for i in range(n + 1): box(*at(s + (e - s) * i / n), 0, *sz(.05, .09), H, 'dark')
                box(*at(m), .05, *sz(e - s, .015), H - .1, 'glass')
                for q in (s + .18, e - .18): 
                    for i in range(5): cyl(*at(q + (i - 2) * .085, -.20), .02, .05, H - .08, 'curtain', seg=12)
            elif kind == 'window': box(*at(m), 0, *sz(e - s, t), .75, 'wall'); box(*at(m), .75, *sz(e - s, .02), H - .95, 'glass'); [box(*at(q), .75, *sz(.05, .08), H - .85, 'dark') for q in (s, m, e)]; box(*at(m), H - .20, *sz(e - s, t), .20, 'wall')
            else:
                box(*at(m), H - .38, *sz(e - s, t), .38, 'wall'); w = e - s
                o2 = box(*at(s + .03 if ax == 'h' else s + .03, 0), 0, w - .04, .045, H - .42, 'oak', .005); o2.data.transform(__import__('mathutils').Matrix.Translation((w / 2, 0, 0))); o2.rotation_euler[2] = (math.radians(80) if ax == 'h' else math.radians(12)); F2.append(('door', *at(s), w, 0, 0 if ax == 'h' else math.pi / 2))
        seg(p, b + t / 2 - (.004 if ax == 'v' else 0), 0, H); cap(a, b)
    for a, b, d in L['bal']:
        y = L['D'] + .11; box((a + b) / 2, y + d / 2, -.14, b - a + .22, d, .12, 'top'); box((a + b) / 2, y + d / 2, -.02, b - a + .1, d - .05, .025, 'deck'); box((a + b) / 2, y + d - .04, 0, b - a + .2, .02, 1.05, 'glass'); box((a + b) / 2, y + d - .04, 1.05, b - a + .2, .05, .04, 'steel')
        for x in (a - .06, b + .06): box(x, y + d / 2, 0, .02, d, 1.05, 'glass'); box(x, y + d / 2, 1.05, .05, d, .04, 'steel')
        F2.append(('balcony', (a + b) / 2, y + d / 2, b - a, d, 0)); plant(a + .45, y + d - .5, .9); plant(b - .45, y + d - .5, .9)
        for q in ((.5,) if b - a < 6 else (.28, .72)):
            x = a + (b - a) * q; cyl(x, y + d * .5, .02, .24, .42, 'stone', bev=.03)
            for i in (-1, 1): box(x + i * .72, y + d * .52, .06, .66, .66, .32, 'cream', .12, foot='seat'); box(x + i * 1.0, y + d * .52, .20, .16, .66, .42, 'cream', .07)
    if 'garden' in L:
        a, b, d = L['garden']; y = L['D'] + .11; box((a + b) / 2, y + d / 2, -.24, b - a + .22, d, .22, 'grass'); box((a + b) / 2, y + .9, -.02, b - a, 1.8, .03, 'deck'); F2.append(('garden', (a + b) / 2, y + d / 2, b - a, d, 0))
        for x in (a - .05, b + .05): box(x, y + d / 2, -.02, .12, d, 1.2, 'wall')
        box((a + b) / 2, y + d, -.02, b - a + .22, .12, 1.2, 'wall')
        for i in range(5): plant(a + .8 + (b - a - 1.6) * i / 4, y + d - .7, 1.5)
        x = (a + b) / 2; box(x, y + .95, .70, 1.7, .9, .04, 'oak', .01, foot='table'); [box(x + i * .7, y + .95, 0, .05, .7, .7, 'steel') for i in (-1, 1)]; [chair(x + i * .5, y + .95 + j * .65, math.pi if j > 0 else 0) for i in (-1, 1) for j in (-1, 1)]
    for k, (a, b, c, d, t) in L['rooms'].items():
        if t == 'stair':
            n = 9; [box(a + .15 + (c - a - .3) * (i + .5) / n, d - .62, 0, (c - a - .3) / n + .01, 1.0, .19 * (i + 1), 'oak', .008) for i in range(n)]; F2.append(('stairs', (a + c) / 2, d - .62, c - a - .3, 1.0, 0)); box((a + c) / 2, d - 1.14, 0, c - a - .3, .02, 1.9, 'glass')
def scene(kind, sqft, out):
    bpy.ops.wm.read_factory_settings(use_empty=True); mats(); F2.clear(); random.seed(7)
    L = layouts.scaled(kind, sqft); shell(L); furnish(L); W, D = L['W'], L['D'] + max([b[2] for b in L['bal']] + [L['garden'][2] if 'garden' in L else 0] or [0])
    json.dump({'L': {k: v for k, v in L.items() if k != 'furn'}, 'walls': layouts.walls(L), 'f': F2}, open(out.rsplit('.', 1)[0] + '.json', 'w'))
    g = box(W / 2, D / 2, -.30, 300, 300, .06, 'ground'); g.is_shadow_catcher = True; bpy.context.scene.render.film_transparent = True; s = bpy.context.scene
    w = bpy.data.worlds.new('w'); s.world = w; w.use_nodes = True; w.node_tree.nodes['Background'].inputs[0].default_value = srgb('#DDEEF9'); w.node_tree.nodes['Background'].inputs[1].default_value = .62
    su = bpy.data.lights.new('s', 'SUN'); su.energy = 3.6; su.angle = math.radians(9); su.color = (1, .93, .82); so = bpy.data.objects.new('s', su); s.collection.objects.link(so); so.rotation_euler = (math.radians(38), math.radians(-24), math.radians(28))
    c = bpy.data.cameras.new('c'); c.lens = 62; co = bpy.data.objects.new('c', c); s.collection.objects.link(co); s.camera = co; co.rotation_euler = (math.radians(25), 0, math.radians(0))
    s.render.engine = 'CYCLES'; s.cycles.device = 'CPU'; s.cycles.samples = 24 if FAST else 32; s.cycles.use_adaptive_sampling = True; s.cycles.adaptive_threshold = .04 if FAST else .035; s.cycles.use_denoising = True; s.cycles.denoiser = 'OPENIMAGEDENOISE'; s.cycles.max_bounces = 5; s.cycles.transparent_max_bounces = 12; s.cycles.caustics_reflective = s.cycles.caustics_refractive = False
    rx, ry = (800, 600) if FAST else (1280, 960); s.render.resolution_x, s.render.resolution_y = rx, ry; s.render.threads_mode = 'FIXED'; s.render.threads = int(os.environ.get('T', 4)); s.view_settings.view_transform = 'AgX'; s.view_settings.look = 'AgX - Medium High Contrast'; s.view_settings.exposure = .45
    pts = [v for x in (-.15, W + .15) for y in (-.35, D + .1) for z in (-.2, H) for v in (x, y, z)]; dg = bpy.context.evaluated_depsgraph_get(); loc, _ = co.camera_fit_coords(dg, pts); co.location = Vector(loc) + co.matrix_world.to_quaternion() @ Vector((0, 0, .3))
    s.render.filepath = out; s.render.image_settings.file_format = 'PNG'; s.render.image_settings.color_mode = 'RGBA'; t = time.time(); bpy.ops.render.render(write_still=True); print('DONE', kind, sqft, round(time.time() - t, 1), 's', flush=True)
for j in sys.argv[1:]:
    if ':' in j: k, q, o = j.split(':'); scene(k, float(q) if q else None, os.path.abspath(o))
