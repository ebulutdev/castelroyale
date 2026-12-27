# Kuşbakışı vuruş nesneleri: ışık ALAN parçalar (yerden sökülen toprak levhası, kaya dişi, savrulan topak, krater, saban izi, mızrak, sancak, flama).
# Güneşi, geceyi, karı oyun verir (client/js/worldfx.js → FX.KABART); burada yalnız biçim, renk, normal ve kor payı pişer (art/fx/kabartma.py).
#   blender -b -P art/fx/kus_yer.py -- [yalnız bu parçalar]      ara dosyalar art/_tmp/kab/kus_yer/
#   python art/fx/kus_yer.py                                     → client/assets/fx/kus_yer.webp, kus_yer_n.webp, kus_yer.json
# Yönlü parçalar beş yöne pişer (kare 0..4: yukarı, yukarı-sağ, sağ, aşağı-sağ, aşağı); sol yan oyunda aynalanır.
import json, math, os, random, sys
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import kabartma as K
KOK = K.KOK
if K.bpy is None:
    if __name__ == '__main__':
        K.paketle('kus_yer', 1024, 83)
        F = os.path.join(KOK, 'client', 'assets', 'fx')
        for u in ('.webp', '_n.webp', '.json'): os.replace(os.path.join(F, 'kab_kus_yer' + u), os.path.join(F, 'kus_yer' + u))
        # Normal sayfası: boş yerler düz, kalite biraz düşük (gözle fark edilmez, dosya yarıya iner)
        from PIL import Image
        n = Image.open(os.path.join(K.KOK, 'client', 'assets', 'fx', 'kus_yer_n.webp')).convert('RGB'); n.save(os.path.join(F, 'kus_yer_n.webp'), quality=80, method=6)
        print('kus_yer', [round(os.path.getsize(os.path.join(F, 'kus_yer' + u)) / 1024) for u in ('.webp', '_n.webp', '.json')], 'KB')
    raise SystemExit
import bpy, bmesh
from mathutils import Vector, Matrix, Euler, noise

sc = K.sahne('kus_yer')
YON = [-90, -45, 0, 45, 90]                       # oyundaki yön (derece, aşağı artı)
disari = lambda d: Vector((math.cos(math.radians(d)), -math.sin(math.radians(d)), 0))
st = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))
istek = lambda ad: not K.ISTEK or ad in K.ISTEK


# ── Gürültü (iki eksende sarar) ───────────────────────────────────────────────────────────────────────────────────────
def gur(h, w, boy, tohum, egim=1.7, enk=1.0):
    """boy: en büyük beneğin karedeki payı (0..1). Ortalama 0, sapma 1"""
    r = np.random.default_rng(tohum); fy, fx = np.fft.fftfreq(h) * h, np.fft.fftfreq(w) * w * enk
    f = np.hypot(fx[None], fy[:, None]); k0 = 1 / boy
    g = np.where(f < k0 * 0.5, 0, 1 / np.maximum(f, k0) ** egim)
    n = np.fft.ifft2(np.fft.fft2(r.standard_normal((h, w))) * g).real
    return (n - n.mean()) / (n.std() + 1e-9)


# ── Malzeme: renk, kor/metal, saydamlık köşeden okunur ────────────────────────────────────────────────────────────────
def boyali(ad='boyali', pas=0.0, olcek=30.0):
    m = K.malz(ad, (1, 1, 1), pas=pas, pas_olcek=olcek); n, l = m.node_tree.nodes, m.node_tree.links
    a = n.new('ShaderNodeAttribute'); a.attribute_name = 'rk'; b = n['Principled BSDF']; l.new(a.outputs['Color'], b.inputs['Base Color']); b.inputs['Roughness'].default_value = 1; b.inputs['Specular IOR Level'].default_value = 0
    k = n.new('ShaderNodeAttribute'); k.attribute_name = 'mk'; l.new(k.outputs['Fac'], n['MSK'].inputs['Color'])
    s = n.new('ShaderNodeAttribute'); s.attribute_name = 'al'; l.new(s.outputs['Fac'], b.inputs['Alpha'])
    return m


def ag(ad, V, F, rk, mk=None, al=None, mal=None, yumus=True):
    me = bpy.data.meshes.new(ad); me.from_pydata([tuple(v) for v in V], [], F); me.update()
    n = len(V); rk = np.broadcast_to(np.asarray(rk, float), (n, 3))
    a = me.attributes.new('rk', 'FLOAT_COLOR', 'POINT'); a.data.foreach_set('color', np.c_[rk, np.ones(n)].astype(np.float32).ravel())
    for isim, d, var in (('mk', mk, 0.0), ('al', al, 1.0)):
        a = me.attributes.new(isim, 'FLOAT', 'POINT'); a.data.foreach_set('value', np.broadcast_to(np.asarray(var if d is None else d, np.float32), (n,)).copy().astype(np.float32))
    if yumus: me.polygons.foreach_set('use_smooth', [True] * len(me.polygons))
    if mal: me.materials.append(mal)
    o = bpy.data.objects.new(ad, me); sc.collection.objects.link(o); return o


B_TOPRAK = boyali('toprak', 0.02, 26); B_KAYA = boyali('kaya', 0.012, 12); B_OT = boyali('ot'); B_KUMAS = boyali('kumas', 0.004, 120); B_YER = boyali('yer', 0.012, 20)
tunc = K.malz('tunc', (.50, .33, .10), metal=1, leke=.40, pas=.010, olcek=9); altin = K.malz('altin', (.72, .47, .13), metal=1, leke=.22, pas=.004); celik = K.malz('celik', (.50, .53, .58), metal=1, leke=.28, pas=.006, olcek=10)
deri = K.malz('deri', (.115, .058, .030), leke=.4, pas=.012, pas_olcek=40); ahsap = K.malz('ahsap', (.17, .098, .050), leke=.45, pas=.012, pas_olcek=30, olcek=12); bez = K.malz('bez', (.56, .56, .56), pas=.006, pas_olcek=70, leke=.12)
kor = K.malz('kor', (.55, .20, .05), isi=1)
# Yer altını gizleyen düzlem: nesne topraktan çıkmış görünür
h_ = bpy.data.materials.new('gizle'); h_.use_nodes = True; h_.node_tree.nodes.clear(); ho = h_.node_tree.nodes.new('ShaderNodeHoldout'); hc = h_.node_tree.nodes.new('ShaderNodeOutputMaterial'); h_.node_tree.links.new(ho.outputs[0], hc.inputs[0])
me = bpy.data.meshes.new('yer'); me.from_pydata([(-9, -9, 0), (9, -9, 0), (9, 9, 0), (-9, 9, 0)], [], [(0, 1, 2, 3)]); me.materials.append(h_); YER = bpy.data.objects.new('yer', me); sc.collection.objects.link(YER)
TOPRAK1, TOPRAK2, TOPRAK3, OT1, OT2, TAS1, TAS2 = [np.array(c) for c in ((.032, .020, .012), (.078, .049, .028), (.150, .102, .060), (.052, .066, .020), (.150, .150, .052), (.070, .070, .072), (.205, .200, .190))]
karis = lambda a, b, t: a + (b - a) * np.clip(t, 0, 1)[..., None]


# ── Kütleler ─────────────────────────────────────────────────────────────────────────────────────────────────────────
def tas_ag(r, tohum, kose=13, puruz=.10, bol=2, renk=(TAS1, TAS2), basik=.78, mal=None):
    """Yontuk taş ya da topak"""
    rn = random.Random(tohum); bm = bmesh.new()
    for _ in range(kose):
        v = Vector((rn.gauss(0, 1), rn.gauss(0, 1), rn.gauss(0, 1))).normalized(); bm.verts.new(Vector((v.x, v.y * rn.uniform(.75, 1), v.z * basik)) * r)
    h = bmesh.ops.convex_hull(bm, input=bm.verts); bmesh.ops.delete(bm, geom=[g for g in h['geom_interior'] if isinstance(g, bmesh.types.BMVert)], context='VERTS')
    bmesh.ops.bevel(bm, geom=list(bm.edges), offset=r * .07, segments=1, affect='EDGES'); bmesh.ops.triangulate(bm, faces=bm.faces)
    if bol: bmesh.ops.subdivide_edges(bm, edges=bm.edges, cuts=bol, use_grid_fill=True)
    k = Vector((tohum * 7.31, tohum * 1.7, 0))
    for v in bm.verts: q = v.co / r; v.co += v.co.normalized() * r * puruz * (noise.fractal(q * 1.8 + k, .8, 2.1, 5) + .5 * noise.noise(q * 7 + k))
    V = [v.co.copy() for v in bm.verts]; F = [[v.index for v in f.verts] for f in bm.faces] if not bm.verts.index_update() else []; bm.free()
    t = np.array([.5 + .5 * noise.noise(v / r * 2.6 + k) + .25 * noise.noise(v / r * 9 + k) for v in V])
    return ag('tas', V, F, karis(renk[0], renk[1], t), mal=mal or B_KAYA, yumus=False)


def cim(P, N, n, boy, tohum, mal=None):
    """P'ye (nokta) N yönünde (üst normal) n ot bıçağı"""
    rn = np.random.default_rng(tohum); V, F, R = [], [], []
    for i in range(n):
        p = P[rn.integers(len(P))] + rn.normal(0, .012, 3); a = rn.uniform(0, 6.283); y = np.array([math.cos(a), math.sin(a), 0]); u = N + rn.normal(0, .55, 3); u /= np.linalg.norm(u); b = boy * rn.uniform(.5, 1.3); w = .012 * rn.uniform(.8, 1.7)
        e = p + u * b * .6; s = p + u * b + y * b * .45; q = np.cross(u, y); q = q / (np.linalg.norm(q) + 1e-6) * w; j = len(V)
        V += [p - q, p + q, e + q * .7, e - q * .7, s]; F += [(j, j + 1, j + 2, j + 3), (j + 3, j + 2, j + 4)]
        c = karis(OT1, OT2, np.array([rn.random() ** 1.2]))[0]; R += [c * .55, c * .55, c, c, c * 1.35]
    return ag('cim', V, F, np.array(R), mal=mal or B_OT, yumus=False)


def levha_yap(tohum, r=.60, kal=.30, sik=560):
    """Yerden kopmuş çim ve toprak kütlesi: üstü otlu, yanı katmanlı toprak, altı köklü ve korlu. Üst yüzü z = 0"""
    rn = random.Random(tohum); M = 84; ks = 7
    A = sorted((i + rn.uniform(-.32, .32)) / ks * math.tau for i in range(ks)); R = [r * rn.uniform(.74, 1.16) for _ in range(ks)]
    def dis(a):
        for i in range(ks):
            a0, a1 = A[i], A[(i + 1) % ks] + (math.tau if i == ks - 1 else 0); q = a if a >= A[0] else a + math.tau
            if a0 <= q <= a1:
                p, s = Vector((math.cos(a0), math.sin(a0))) * R[i], Vector((math.cos(a1), math.sin(a1))) * R[(i + 1) % ks]; d = Vector((math.cos(q), math.sin(q))); e = s - p; k = d.x * e.y - d.y * e.x
                return (p.x * e.y - p.y * e.x) / k if abs(k) > 1e-6 else R[i]
        return r
    k0 = Vector((tohum * 3.7, tohum * 1.3, 0)); V, C, MK, UST = [], [], [], []
    ust = [0, .14, .28, .42, .56, .68, .79, .89, .96, 1.0]; yan = 8; alt = [.9, .72, .5, .26, 0]
    halka = [(f, 'u') for f in ust] + [((j + 1) / yan, 'y') for j in range(yan)] + [(f, 'a') for f in alt]
    for f, t in halka:
        for i in range(M):
            a = i / M * math.tau; q = dis(a) * (1 + .05 * noise.noise(Vector((math.cos(a) * 5, math.sin(a) * 5, 0)) + k0)); d = Vector((math.cos(a), math.sin(a), 0))
            if t == 'u':
                p = d * q * f; p.z = .035 * noise.fractal(p * 3 + k0, .8, 2, 4) - .05 * max(0, f - .86) / .14; g = .5 + .5 * noise.fractal(p * 5 + k0, .7, 2, 4)
                c = karis(OT1, OT2, np.array([g]))[0]; kn = float(st(.70, .90, f + .14 * noise.noise(p * 7 + k0))); c = c * (1 - kn) + karis(TOPRAK1, TOPRAK3, np.array([g + .1]))[0] * kn; m = 0
            elif t == 'y':
                kat = noise.noise(Vector((a * 1.1, f * 5.2, 3)) + k0); ic = 1 - .10 * f + .085 * kat + .06 * noise.noise(Vector((math.cos(a) * 7, math.sin(a) * 7, f * 6)) + k0); p = d * q * ic; p.z = -.05 - kal * f * (1 + .22 * noise.noise(d * 3 + k0))
                g = .45 + .55 * kat + .35 * noise.noise(p * 16 + k0); c = karis(TOPRAK1, TOPRAK3, np.array([g * (1 - .45 * f)]))[0]; v = 1 - abs(noise.noise(p * 6.5 + k0 * 2)) * 5.5; m = max(0, v) * st(.25, 1, f)
            else:
                p = d * q * f * .9; p.z = -.05 - kal * (1.0 + .42 * (1 - f)) + .07 * noise.fractal(p * 6 + k0, .8, 2, 4); g = .35 + .5 * noise.noise(p * 13 + k0); c = karis(TOPRAK1, TOPRAK2, np.array([g]))[0]; v = 1 - abs(noise.noise(p * 5 + k0 * 2)) * 4.2; m = .30 + .8 * max(0, v)
            V.append(p); C.append(c); MK.append(.5 + .5 * min(1, m) if m > .02 else 0)
            if t == 'u' and .1 < f < .83: UST.append(np.array(p))
    n = len(halka); F = [(j * M + i, (j + 1) * M + i, (j + 1) * M + (i + 1) % M, j * M + (i + 1) % M) for j in range(n - 1) for i in range(M)]
    L = [ag('levha', V, F, np.array(C), MK, mal=B_TOPRAK), cim(UST, np.array([0, 0, 1.]), sik, .10, tohum)]
    for i in range(9):                                       # yanına gömülü taşlar
        a = rn.uniform(0, math.tau); s = rn.uniform(.035, .085); o = tas_ag(s, tohum * 40 + i, bol=1); q = dis(a) * .95; o.location = (math.cos(a) * q, math.sin(a) * q, -.05 - kal * rn.uniform(.15, .95)); L.append(o)
    for i in range(12):                                      # sarkan kökler
        a = rn.uniform(0, math.tau); q = dis(a) * rn.uniform(.5, 1); p = Vector((math.cos(a) * q, math.sin(a) * q, -kal * rn.uniform(.5, 1.1))); c = bpy.data.curves.new('kok', 'CURVE'); c.dimensions = '3D'; c.bevel_depth = .006; s = c.splines.new('POLY'); s.points.add(5); y = Vector((rn.gauss(0, 1), rn.gauss(0, 1), -.9)).normalized()
        for j in range(6): s.points[j].co = (*p, 1); p = p + y * .035 + Vector((rn.gauss(0, .014), rn.gauss(0, .014), -.008))
        o = bpy.data.objects.new('kok', c); o.data.materials.append(ahsap); sc.collection.objects.link(o); L.append(o)
    ust_ = bpy.data.objects.new('dugum', None); sc.collection.objects.link(ust_)
    for o in L: o.parent = ust_
    return ust_, L


def dagit(n, R, tohum, r, basik=1.0, ic=0.0, toprak=.7):
    """Dibe dökülmüş topak ve taş"""
    rn = random.Random(tohum); L = []; AG = [tas_ag(1, tohum * 9 + i, 11, .16, 1, (TOPRAK1, TOPRAK3) if i < 5 else (TAS1, TAS2), mal=B_TOPRAK if i < 5 else B_KAYA) for i in range(8)]
    for a in AG: a.hide_render = True
    for i in range(n):
        a, q = rn.uniform(0, math.tau), ic + (1 - ic) * rn.random() ** .7; s = rn.uniform(*r) * (1.25 - .6 * q); o = bpy.data.objects.new('k', AG[rn.randrange(5) if rn.random() < toprak else 5 + rn.randrange(3)].data)
        o.scale = (s, s, s * .8); o.location = (math.cos(a) * R * q, math.sin(a) * R * q * basik, s * .25); o.rotation_euler = [rn.uniform(0, 6.28) for _ in range(3)]; sc.collection.objects.link(o); L.append(o)
    return L


def yonlu(ug, egim, ofs=0.0, z=0.0, burgu=0.0):
    """ug: dugum. Kare i: dışarı YON[i]; iç kenarı egim derece kalkar"""
    def fn(i):
        d = disari(YON[i]); eks = Vector((0, 0, 1)).cross(d); ug.matrix_world = Matrix.Translation(d * ofs + Vector((0, 0, z * (1, 1, 1, 1.05, 1.15)[i] if z else 0))) @ Matrix.Rotation(math.radians(egim * ((1, .95, .85, .52, .30)[i] if z else 1)), 4, eks) @ Matrix.Rotation(math.radians(burgu + YON[i] * .9), 4, 'Z')
    return fn


# ── 1. Yerden sökülen levhalar ───────────────────────────────────────────────────────────────────────────────────────
for no, (toh, r, kal, eg, z) in enumerate(((3, .62, .30, 44, .30), (8, .54, .34, 58, .34), (15, .70, .26, 33, .22))):
    ad = f'levha{no}'
    if not istek(ad): continue
    ug, L = levha_yap(toh, r, kal); D = dagit(46, .62, toh + 50, (.03, .085), .8, .25)
    K.pisir(ad, L + D + [YER], 1.72, 1.55, dik=True, ppm=72, capa=(.86, 1.02), kare=5, hazirla=yonlu(ug, eg, .06, z))

# ── 2. Kaya dişleri: sipsivri kırık taş demeti, dibinde kor damarları ────────────────────────────────────────────────
def dis_yap(tohum, adet, boy, damar=.42, koyu=1.0):
    rn = random.Random(tohum); L = []
    for i in range(adet):
        h = boy * (1 if i == 0 else rn.uniform(.38, .74)); w = h * rn.uniform(.19, .26); ks = rn.choice((4, 5)); A = [(j + rn.uniform(-.25, .25)) / ks * math.tau for j in range(ks)]; k0 = Vector((tohum * 2.3 + i * 5, i, 0)); V, C, MK = [], [], []; sat = 26; sek = ks * 6
        for s in range(sat + 1):
            f = s / sat; dar = (1 - f * .80) ** .85 * (1 - .07 * math.sin(f * 9 + i)) if f < .82 else (1 - .656) ** .85 * (1 - (f - .82) / .18 * .86)
            for j in range(sek):
                q = j / 6; a0, a1 = A[int(q)], A[(int(q) + 1) % ks] + (math.tau if int(q) == ks - 1 else 0); t = q % 1; p = Vector((math.cos(a0), math.sin(a0), 0)).lerp(Vector((math.cos(a1), math.sin(a1), 0)), t) * w * dar
                p += Vector((.10 * f * f * h * math.sin(i * 2), .10 * f * f * h * math.cos(i * 2), 0)); p.z = f * h * (1 + .13 * math.cos(j / sek * math.tau + i) * (f > .8)) - .25; b = noise.fractal(Vector((p.x * 5, p.y * 5, p.z * 2.2)) + k0, .8, 2.1, 5); n_ = Vector((p.x, p.y, 0)); p += n_.normalized() * w * .16 * b if n_.length > 1e-5 else Vector()
                kat = .5 + .5 * noise.noise(Vector((p.x * 3, p.y * 3, p.z * 7)) + k0); c = karis(TAS1 * np.array([.95, .88, .80]), TAS2 * np.array([1.05, .98, .88]), np.array([kat * .8 + .25 * b]))[0] * koyu; tz = p.z; c = c * (1 - .7 * float(st(.35, 0, tz))) + TOPRAK2 * .7 * float(st(.35, 0, tz)); v = 1 - abs(noise.noise(p * 5.0 + k0 * 3)) * 6
                V.append(p); C.append(c); MK.append(.5 + .5 * min(1, max(0, v) * float(st(damar * h, .02, tz)) * (1.2 if damar < .5 else 1.9)) if v > 0 and tz < h * damar else 0)
        F = [(s * sek + j, s * sek + (j + 1) % sek, (s + 1) * sek + (j + 1) % sek, (s + 1) * sek + j) for s in range(sat) for j in range(sek)] + [tuple(sat * sek + j for j in range(sek))]
        o = ag('dis', V, F, np.array(C), MK, mal=B_KAYA, yumus=False); a = i * 2.4 + rn.uniform(-.4, .4); q = 0 if i == 0 else boy * rn.uniform(.13, .22); o.matrix_world = Matrix.Translation((math.cos(a) * q, math.sin(a) * q, 0)) @ Euler((rn.uniform(-.24, .24) - math.sin(a) * .3 * (i > 0), rn.uniform(-.24, .24) + math.cos(a) * .3 * (i > 0), rn.uniform(0, 6))).to_matrix().to_4x4(); L.append(o)
    ug = bpy.data.objects.new('dugum', None); sc.collection.objects.link(ug)
    for o in L: o.parent = ug
    return ug, L

for no, (toh, n, boy) in enumerate(((5, 5, 1.75), (12, 4, 1.35))):
    ad = f'dis{no}'
    if not istek(ad): continue
    ug, L = dis_yap(toh, n, boy); D = dagit(60, .72, toh + 70, (.03, .11), .8, .15, .55)
    K.pisir(ad, L + D + [YER], 1.95, 1.95, dik=True, ppm=62, capa=(.975, 1.52), kare=5, hazirla=yonlu(ug, 21, 0, 0))

# ── 3. Savrulan topaklar: dönerken sekiz kare ────────────────────────────────────────────────────────────────────────
for no in range(3):
    ad = f'topak{no}'
    if not istek(ad): continue
    if no == 0: ug, L = levha_yap(31, .20, .17, 260)
    elif no == 1: L = [tas_ag(.21, 77, 12, .10, 3)]; ug = L[0]
    else: L = [tas_ag(.19, 91, 16, .22, 3, (TOPRAK1, TOPRAK3), mal=B_TOPRAK)]; ug = L[0]
    e = Vector((.5, .8, .35)).normalized()
    def don(i, ug=ug, no=no): ug.matrix_world = Matrix.Translation((0, 0, .06 if no == 0 else 0)) @ Matrix.Rotation(i / 8 * math.tau, 4, e) @ Euler((.4, .2, no)).to_matrix().to_4x4()
    K.pisir(ad, L, .62, .62, dik=True, ppm=78, capa=(.31, .31), kare=8, hazirla=don)


# ── Arazi: yükseklik haritasından ağ (yere yatan parçalar) ───────────────────────────────────────────────────────────
def arazi(ad, H, rgb, al, mk, en, boy, sar=False):
    h, w = H.shape; X = (np.arange(w) + .5) / w * en - en / 2; Y = boy / 2 - (np.arange(h) + .5) / h * boy; xx, yy = np.meshgrid(X, Y); V = np.c_[xx.ravel(), yy.ravel(), H.ravel()]; q = np.arange(h * w).reshape(h, w)
    F = np.stack([q[:-1, :-1], q[1:, :-1], q[1:, 1:], q[:-1, 1:]], -1).reshape(-1, 4).tolist()
    return ag(ad, V, F, rgb.reshape(-1, 3), mk.ravel(), al.ravel(), B_YER)


def serp(L, n, yer, r, tohum, toprak=.72, kopya=0.0):
    """yer(rn) → (x, y, z, pay). kopya: x boyunca sarma (döşenen şerit)"""
    rn = random.Random(tohum); AG = [tas_ag(1, tohum * 9 + i, 11, .16, 1, (TOPRAK1, TOPRAK3) if i < 5 else (TAS1, TAS2), mal=B_TOPRAK if i < 5 else B_KAYA) for i in range(8)]
    for a in AG: a.hide_render = True
    for i in range(n):
        x, y, z, pay = yer(rn); s = (r[0] + (r[1] - r[0]) * rn.random() ** 2.2) * pay; e = [rn.uniform(0, 6.28) for _ in range(3)]; a = AG[rn.randrange(5) if rn.random() < toprak else 5 + rn.randrange(3)].data
        for k in ((0, -kopya, kopya) if kopya else (0,)): o = bpy.data.objects.new('k', a); o.scale = (s, s, s * .8); o.location = (x + k, y, z + s * .3); o.rotation_euler = e; sc.collection.objects.link(o); L.append(o)


if istek('krater'):
    E = 5.8; N = 420; X = (np.arange(N) + .5) / N * E - E / 2; xx, yy = np.meshgrid(X, X[::-1]); r = np.hypot(xx, yy); th = np.arctan2(yy, xx); g1, g2, g3 = gur(N, N, .22, 1), gur(N, N, .07, 2, 1.4), gur(N, N, .5, 3)
    isn = np.zeros_like(r); rn = random.Random(4)
    for i in range(26): a = i / 26 * math.tau + rn.uniform(-.14, .14); d = np.abs((th - a + math.pi) % math.tau - math.pi); isn = np.maximum(isn, np.exp(-(d * r / (.05 + .085 * r)) ** 2) * rn.uniform(.35, 1) * st(1, .55, r / rn.uniform(2.1, 3.3)))
    def hucre(adet, tohum):                      # çatlamış kabuk: komşu hücre sınırına uzaklık (0 çatlakta)
        q = np.random.default_rng(tohum).uniform(-1.7, 1.7, (adet, 2)); d = np.sort(np.stack([np.hypot(xx + .05 * g2 - a, yy + .05 * g1 - b) for a, b in q]), 0)[:2]; return d[1] - d[0]
    a0 = 1.20 * (1 + .06 * g1); H = np.where(r < a0, -.74 * (1 - (r / a0) ** 2.0), 0); s = .40 * (1 + .30 * g1 + .12 * g2); q = r - 1.42 * (1 + .045 * g1); H += s * np.exp(-(q / np.where(q > 0, .30, .17)) ** 2); H += .24 * isn * np.exp(-np.maximum(0, r - 1.45) / .65) * st(1.2, 1.6, r); H += (.018 * g2 + .035 * g1) * st(2.9, 1.0, r)
    ck = hucre(70, 6); yar = st(.055, .008, ck) * st(1.18, .95, r); H -= .10 * yar; H += .05 * st(0, .12, ck) * st(1.1, .8, r)
    ko = st(1.20, .55, r + .10 * g1); rgb = karis(karis(TOPRAK2 * .9, TOPRAK3 * 1.3, .30 + .24 * g2 + .62 * np.exp(-((r - 1.42) / .24) ** 2)), TOPRAK1 * .62, ko * .92); rgb = rgb * (1 - .8 * yar[..., None])
    al = st(.02, .30, isn * st(3.0, 1.5, r) * 1.05 + .20 * g2 * st(1.3, 1.7, r) + (1.86 - r) * .55); al = np.maximum(al, st(1.72, 1.50, r)) * st(2.88, 2.5, r)
    isi = np.clip(yar * st(1.15, .35, r + .12 * g1) * 1.1 + .25 * st(.5, .1, r), 0, 1); mk = np.where(isi > .03, .5 + .5 * isi, 0)
    L = [arazi('krater', H, rgb, al, mk, E, E)]
    def yer(rn): a = rn.uniform(0, math.tau); q = 1.05 + abs(rn.gauss(0, .55)); return math.cos(a) * q, math.sin(a) * q, .22 * math.exp(-((q - 1.34) / .3) ** 2), 1.2 if q < 1.7 else .75
    serp(L, 190, yer, (.022, .13), 5); K.pisir('krater', L, E, E, ppm=62)

if istek('oluk'):                                 # komutanın atının sürdüğü toprak: iki yana devrilmiş kabartı, içinde nal izleri. x boyunca sarar
    E, B = 6.0, 2.9; W, HH = 900, 435; g1, g2, g3 = gur(HH, W, .16, 21), gur(HH, W, .05, 22, 1.35), gur(HH, W, .3, 23); px = np.arange(W) / W * math.tau; X = (np.arange(W) + .5) / W * E - E / 2; Y = B / 2 - (np.arange(HH) + .5) / HH * B; xx, yy = np.meshgrid(X, Y)
    dal = sum(a * np.sin(px * k + f) for k, a, f in ((2, .05, 1), (5, .05, 2.2), (9, .035, .4)))[None]; bo = 1 + sum(a * np.sin(px * k + f) for k, a, f in ((3, .22, 0), (7, .2, 1.3), (13, .16, 2)))[None]; bo2 = 1 + sum(a * np.sin(px * k + f) for k, a, f in ((4, .22, 2), (6, .2, .3), (12, .16, 4)))[None]
    H = np.zeros_like(xx); al = np.zeros_like(xx)
    for yon, b in ((1, bo), (-1, bo2)):
        y = yy * yon; H += .54 * b * np.exp(-((y - .66 - dal) / np.where(y > .66 + dal, .27, .15)) ** 2); al = np.maximum(al, st(-.12, .16, (1.02 + dal - y) * 1.1 + .17 * g2 + .27 * g1) * (y >= 0))
    H -= .52 * np.exp(-(np.abs(yy + .05 * g3) / .40) ** 2.6); H += .030 * g2 + .055 * g1; ciz = np.sin(yy * 26 + 1.4 * g3) * .020 * np.exp(-(yy / .5) ** 4); H += ciz
    rn = random.Random(3)
    for i in range(18):                           # nal izi: açık yayı geriye bakar
        cx, cy = -E / 2 + (i + .5) / 18 * E + rn.uniform(-.06, .06), (.15 if i % 2 else -.15) + rn.uniform(-.09, .09); dx = (xx - cx + E / 2) % E - E / 2; d = np.hypot(dx, (yy - cy)); a = np.arctan2(yy - cy, dx); H -= .085 * np.exp(-((d - .105) / .036) ** 2) * st(2.75, 2.2, np.abs(a)); H -= .03 * np.exp(-(d / .12) ** 4)
    rgb = karis(karis(TOPRAK2 * .8, TOPRAK3 * 1.45, .25 + .22 * g2 + H * 2.1), TOPRAK1 * (1.05 + .28 * g2 + .16 * g1)[..., None], .92 * st(.14, -.30, H + .03 * g2)); al *= st(B / 2, B / 2 - .16, np.abs(yy)); L = []
    k = lambda a: np.concatenate([a[:, -90:], a, a[:, :90]], 1); L.append(arazi('oluk', k(H), k(rgb), k(al), k(np.zeros_like(H)), E * (W + 180) / W, B))
    def yer(rn): y = .74 + abs(rn.gauss(-.05, .26)); yon = rn.choice((-1, 1)); return rn.uniform(-E / 2, E / 2), y * yon, .44 * math.exp(-((y - .68) / .22) ** 2), 1.3 if y < 1.05 else .7
    serp(L, 260, yer, (.03, .17), 8, .84, E); K.pisir('oluk', L, E, B, ppm=62)

if istek('yigin'):                                # hattın sonunda önüne yığdığı toprak: yön +x
    E = 3.6; N = 330; X = (np.arange(N) + .5) / N * E - E / 2; xx, yy = np.meshgrid(X, X[::-1]); g1, g2 = gur(N, N, .2, 31), gur(N, N, .07, 32, 1.35); x = xx + .5; r = np.hypot(x, yy); th = np.abs(np.arctan2(yy, x)); pay = st(1.75, .75, th + .12 * g1); R0 = 1.12 + .06 * g1
    H = .62 * pay * np.exp(-((r - R0) / np.where(r > R0, .30, .17)) ** 2) * (1 + .3 * g1) - .24 * st(.95, .3, r) * st(2.9, 1.2, th) + .016 * g2 + .02 * g1; al = np.maximum(st(-.15, .2, (1.52 - r) * .9 + .22 * g2 + .12 * g1) * st(1.95, 1.2, th + .15 * g1), .9 * st(.95, .35, r + .12 * g1) * st(3.9, 1.7, th)); al *= st(E / 2, E / 2 - .2, np.maximum(np.abs(xx), np.abs(yy)))
    rgb = karis(TOPRAK1 * 1.2, TOPRAK3 * 1.15, .28 + .24 * g2 + H * 1.3); L = [arazi('yigin', H, rgb, al, np.zeros_like(H), E, E)]
    def yer(rn): a = rn.gauss(0, .75); q = 1.15 + rn.gauss(.06, .17); return math.cos(a) * q - .5, math.sin(a) * q, .34 * math.exp(-((q - 1.12) / .2) ** 2) * math.exp(-(a / 1.1) ** 4), 1.3
    serp(L, 130, yer, (.028, .16), 14, .78); K.pisir('yigin', L, E, E, ppm=62)


# ── Mızrak ───────────────────────────────────────────────────────────────────────────────────────────────────────────
def don_yap(P, mal, sek=24, ad='don'):
    """Dönel gövde: P = [(yarıçap, z)…]"""
    V = [(r * math.cos(k / sek * math.tau), r * math.sin(k / sek * math.tau), z) for r, z in P for k in range(sek)]; F = [(j * sek + k, j * sek + (k + 1) % sek, (j + 1) * sek + (k + 1) % sek, (j + 1) * sek + k) for j in range(len(P) - 1) for k in range(sek)]
    me = bpy.data.meshes.new(ad); me.from_pydata(V, [], F); me.update(); me.polygons.foreach_set('use_smooth', [True] * len(F)); me.materials.append(mal); o = bpy.data.objects.new(ad, me); sc.collection.objects.link(o); return o


def namlu(P, kalin, mal, z0=0.0):
    """Yassı dövme namlu: P = [(yarı en, z)…], ortası sırtlı; ağzı xz düzleminde"""
    V, F = [], []; n = len(P); KS = (-1, -.72, 0, .72, 1)
    for yz in (1, -1):
        for w, z in P: V += [(u * w, yz * kalin * (0 if abs(u) == 1 else .55 if u else 1) * min(1, w / .05 + .25), z + z0) for u in KS]
    for y in range(2):
        for j in range(n - 1):
            for k in range(4): a = y * n * 5 + j * 5 + k; F.append((a, a + 1, a + 6, a + 5) if y else (a, a + 5, a + 6, a + 1))
    me = bpy.data.meshes.new('namlu'); me.from_pydata(V, [], F); me.update(); me.materials.append(mal); o = bpy.data.objects.new('namlu', me); sc.collection.objects.link(o); return o


mz_altin = K.malz('mz_altin', (.50, .29, .065), metal=.55, leke=.35, pas=.008, olcek=12); mz_celik = K.malz('mz_celik', (.13, .14, .16), metal=.5, leke=.35, pas=.010, olcek=14)


def yaprak(P, kalin):
    """Dövme yaprak uç: P = [(yarı en, z)…]. Orta sırt iki yüzü ayırır (sol koyu, sağ açık), ağzı bilenmiş parlak bir pahtır, yüzlerde birer kan oluğu"""
    KS = (-1, -.80, -.46, -.32, -.07, .07, .32, .46, .80, 1); YK = (0, .26, .56, .60, 1, 1, .60, .56, .26, 0)
    KY, AC, AG = np.array([.040, .046, .058]), np.array([.17, .185, .21]), np.array([.50, .53, .57])
    RK = (AG * .62, KY, KY * .42, KY * 1.25, AG * .80, AC, AC * .40, AC * .92, AG)
    zz = np.interp(np.linspace(0, 1, 46), np.linspace(0, 1, len(P)), [z for _, z in P]); ww = np.interp(zz, [z for _, z in P], [w for w, _ in P]); V, F, C = [], [], []; r = random.Random(9)
    for yz in (1, -1):
        for j in range(len(zz) - 1):
            for k in range(9):
                d = 1 + .30 * noise.noise((k * 3.1, zz[j] * 17, yz)) + r.uniform(-.07, .07); n = len(V)
                for w, z, u, q in ((ww[j], zz[j], KS[k], YK[k]), (ww[j + 1], zz[j + 1], KS[k], YK[k]), (ww[j + 1], zz[j + 1], KS[k + 1], YK[k + 1]), (ww[j], zz[j], KS[k + 1], YK[k + 1])): V.append((u * w * yz, yz * kalin * q * min(1, w / .10 + .1), z)); C.append(RK[k] * d)
                F.append((n + 3, n + 2, n + 1, n))
    return ag('yaprak', V, F, np.array(C), np.full(len(V), .22), mal=B_KUMAS, yumus=False)


FLA = (104, 66); fu, fq = np.meshgrid(np.linspace(0, 1, FLA[0]), np.linspace(-1, 1, FLA[1])); FLB = 1.02 * (1 - .30 * (1 - np.abs(fq)))      # flama: saptan uzaklık payı, sap boyunca yeri; kırlangıç kuyruk
def flama_renk():
    """Altın kenar ve burç arması; gerisi gri (oyunda krallık rengi), kıvrımın çukuru koyu"""
    X, Q = fu * FLB, fq * .345; kn = np.minimum(np.minimum(X + .02, .345 - np.abs(Q)), (FLB - X) * .82); A = st(.012, .022, kn) * st(.082, .072, kn); x, y = X - .37, Q                      # arma sapa dik durur: burcun tepesi sapa bakar
    g = (np.abs(y) < .130) & (x > -.03) & (x < .20); d = (np.abs(y) < .185) & (x > -.14) & (x < -.02) & ~((np.abs(np.abs(y) - .074) < .030) & (x < -.080)); k = (np.abs(y) < .185) & (x > .155) & (x < .205); kapi = (np.abs(y) < .042) & (x > .08) & (x < .21); A = np.maximum(A, np.where((g | d | k) & ~kapi, 1., 0.))
    gr = gur(FLA[1], FLA[0], .1, 5, 1.2); kat = .80 + .34 * np.cos(fu * 10.5 + fq * 1.1 - .5) * np.minimum(1, fu * 3); rgb = ((.40 + .03 * gr) * kat)[..., None] * np.ones(3) * (1 - A[..., None]) + np.array([.60, .36, .080]) * (.70 + .30 * kat)[..., None] * A[..., None]
    return rgb.reshape(-1, 3), (A * .30).ravel()


def flama_yaz(o, M, yon, kal):
    """Sapın iki bağı arasından yon'e (dünya) sarkan bez; kal: dalganın boyu (m)"""
    a, b = M @ Vector((0, 0, 2.20)), M @ Vector((0, 0, 2.96)); s = np.array(a - b); y = np.array(Vector(yon).normalized()); n = np.cross(s / np.linalg.norm(s), y); n /= np.linalg.norm(n); X = fu * FLB; bz = np.minimum(1, fu * 2.2) ** .8
    P = np.array((a + b) / 2) + (fq * .5 * (1 - .10 * np.sin(fu * 3.0)))[..., None] * s + (X * (1 - .06 * bz))[..., None] * y + (bz * kal * (np.sin(fu * 10.5 + fq * 1.1) + .35 * np.sin(fu * 19 - fq * 2)))[..., None] * n + (.10 * fu ** 2 * np.abs(fq))[..., None] * np.array([0, 0, -1.])
    o.data.vertices.foreach_set('co', P.reshape(-1, 3).astype(np.float32).ravel()); o.data.update()


def mizrak_yap():
    """Ucu z = 0'da aşağı bakan ağır mızrak; boyu 3,2 m. Omuzu geniş, ucu sivri demir: saplı dururken de nereye baktığı okunur"""
    L = [don_yap([(.002, .86), (.034, .88), (.036, 1.2), (.038, 1.8), (.035, 2.5), (.031, 3.04), (.002, 3.05)], K.malz('disbudak', (.20, .115, .055), leke=.5, pas=.014, pas_olcek=30, olcek=14))]
    L.append(yaprak([(.004, -.05), (.030, .02), (.075, .16), (.120, .34), (.162, .52), (.188, .66), (.176, .73), (.100, .79), (.050, .86)], .085)); L[-1]['yuz'] = 1; L.append(don_yap([(.030, .74), (.044, .80), (.040, .90), (.044, .99), (.034, 1.03)], mz_celik))
    L.append(namlu([(.004, -.02), (.15, .0), (.18, .03), (.12, .085), (.05, .11)], .030, mz_altin, .93)); L[-1]['yuz'] = 1      # yan kanatlar
    for z, r in ((1.07, .050), (1.13, .046), (1.62, .046), (2.12, .046), (2.98, .044)): L.append(don_yap([(.03, z - .028), (r, z - .018), (r + .006, z), (r, z + .018), (.03, z + .028)], mz_altin))
    L.append(don_yap([(.040 + .006 * (j % 2), 1.65 + j * .0205) for j in range(23)], deri)); L.append(don_yap([(.034, 3.0), (.050, 3.05), (.038, 3.12), (.012, 3.2), (.002, 3.21)], mz_altin))
    # Boynuna bağlı krallık kurdelesi (gri: oyunda takım rengi)
    for s, (dx, f) in enumerate(((.115, 0), (.085, 1.7))):
        V, F = [], []
        for j in range(27):
            t = j / 26; x = .04 + dx * 3.0 * t; y = .07 * math.sin(t * 8 + f) * t; z = 1.30 + s * .05 - .20 * t * t - .05 * math.sin(t * 10 + f); w = .052 * (1 - .35 * t); V += [(x, y, z - w), (x, y + .008, z + w)]
        F = [(j * 2, j * 2 + 2, j * 2 + 3, j * 2 + 1) for j in range(26)]; me = bpy.data.meshes.new('kurdele'); me.from_pydata(V, [], F); me.update(); me.polygons.foreach_set('use_smooth', [True] * 26); me.materials.append(bez); o = bpy.data.objects.new('kurdele', me); sc.collection.objects.link(o); L.append(o)
    for o in L:                                    # uzaktan da okunan kalın sap
        if o.name.startswith('don'):
            for v in o.data.vertices: v.co.x *= 1.62; v.co.y *= 1.62
    ug = bpy.data.objects.new('dugum', None); sc.collection.objects.link(ug)
    for o in L: o.parent = ug
    # Dibine bağlı flama dünyada yaşar: sapın eğimi ne olursa olsun aşağı sarkar, atanın rengi uzaktan ve kalabalıkta okunur
    rgb, mk = flama_renk(); nu, nv = FLA; fl = ag('flamacik', np.zeros((nu * nv, 3)), [(j * nu + i, j * nu + i + 1, (j + 1) * nu + i + 1, (j + 1) * nu + i) for j in range(nv - 1) for i in range(nu - 1)], rgb, mk, mal=B_KUMAS)
    m = fl.modifiers.new('k', 'SOLIDIFY'); m.thickness = .014; m.offset = 0
    return ug, L, fl

if istek('mizrak') or istek('mizrak_u'):
    ug, L, fl = mizrak_yap()
    SAP = ((-.36, -.06, .93), (-.60, -.14, .79), (-.70, .02, .71), (-.52, .36, .78), (-.20, .46, .87))      # sapın gökteki ucu: atana yatar, kameraya dik bakmaz
    SARK = ((-.80, -.25, -.45), (-.55, -.25, -.75), (-.22, -.20, -.95), (-.55, -.25, -.75), (-.85, -.35, -.40))      # flamanın sarktığı yön: sapa dike yakın
    def sapla(i):
        d = Vector(SAP[i]).normalized(); D = d.to_track_quat('Z', 'Y').to_matrix().to_4x4() @ Matrix.Rotation((0, .5, .9, 1.2, 1.5)[i], 4, 'Z'); ug.matrix_world = M = Matrix.Translation(d * -.10) @ D @ Matrix.Scale(.86, 4)
        k = D.to_3x3().inverted() @ Vector((0, -1, 1))          # bakanın namludan görünen yönü: ağzın yüzü hep ona döner, demirin ortası toprağın üstünde kalır
        for o in L:
            if o.get('yuz'): o.rotation_euler.z = math.atan2(k.y, k.x) - math.pi / 2
        flama_yaz(fl, M, SARK[i], .075)
    K.pisir('mizrak', L + [fl, YER], 2.62, 2.80, dik=True, ppm=74, capa=(2.05, 2.56), kare=5, hazirla=sapla)
    for o in L:
        if o.get('yuz'): o.rotation_euler.z = math.pi / 2
    ug.matrix_world = M = Matrix.Translation((0, 0, .2)) @ Matrix.Rotation(math.radians(-90), 4, 'Y'); flama_yaz(fl, M, (-.62, -.78, 0), .06)
    bpy.context.view_layer.update(); K.pisir('mizrak_u', L + [fl], 3.5, 1.12, ppm=70, capa=(3.40, .31))


# ── Sancak ───────────────────────────────────────────────────────────────────────────────────────────────────────────
CEN, CBOY = 1.24, 1.72; DZ = 3.36                 # kumaş eni, boyu; üst çubuğun yüksekliği
def arma(u, v):
    """u −.5..5 m, v 0..1.72 m (yukarıdan). Altın payı 0..1: kenar, haç, taç"""
    kes_ = CBOY - .30 + .30 * np.abs(u) / (CEN / 2) * 1.0                     # çatal kuyruk
    kn = np.minimum(np.minimum(CEN / 2 - np.abs(u), v - .02), (kes_ - v) * .92); A = st(.035, .050, kn) * st(.125, .110, kn)
    A = np.maximum(A, st(.150, .160, kn) * st(.180, .170, kn))
    x, y = np.abs(u), np.abs(v - .82); kol = lambda a, b: (b < .045 + .115 * (a / .30) ** 2.2) & (a < .30); H = np.where(kol(x, y) | kol(y, x), 1., 0.); H = np.where(np.hypot(x, y) < .10, 1., H); H = np.where((np.hypot(x, y) < .072) & (np.hypot(x, y) > .045), 0, H)
    ty = .44 - v; tac = np.where((x < .19) & (ty > -.055) & (ty < .015), 1., 0.); uc = np.where((ty >= .015) & (ty < .015 + .115 * np.abs(1 - 2 * ((x / .19 * 2.5 + .5) % 1))) & (x < .19), 1., 0.); A = np.maximum(A, np.maximum(H, np.maximum(tac, uc)))
    return A, kes_


def kumas_yap(nu=124, nv=172):
    u = np.linspace(-CEN / 2, CEN / 2, nu); q = np.linspace(0, 1, nv); U, Q = np.meshgrid(u, q); kes_ = CBOY - .30 + .30 * np.abs(U) / (CEN / 2); V_ = Q * kes_; A, _ = arma(U, V_); g = gur(nv, nu, .1, 3, 1.2); dok = .5 + .5 * np.sin(V_ * 260) * np.sin(U * 260)
    gri = (.44 + .035 * g + .02 * dok)[..., None] * np.ones(3); ic = st(.10, .5, V_ / CBOY); gri = gri * (.86 + .14 * ic[..., None]); alt = np.array([.64, .40, .095]) * (.88 + .16 * dok[..., None] + .05 * g[..., None]); rgb = gri * (1 - A[..., None]) + alt * A[..., None]
    F = [(j * nu + i, (j + 1) * nu + i, (j + 1) * nu + i + 1, j * nu + i + 1) for j in range(nv - 1) for i in range(nu - 1)]; o = ag('kumas', np.c_[U.ravel(), 0 * U.ravel(), DZ - V_.ravel()], F, rgb.reshape(-1, 3), (A * .30).ravel(), mal=B_KUMAS); m = o.modifiers.new('k', 'SOLIDIFY'); m.thickness = .016; m.offset = 0
    return o, U, V_


def dalgali(U, V_, f):
    """Rüzgârda sallanan kumaş. f: tur (0..2π)"""
    k = V_ / CBOY; s = k ** 1.15; y = s * (.17 * np.sin(k * 5.2 - f) + .075 * np.sin(k * 9.6 - 2 * f + U * 3.2)) + k * .085 * np.sin(U * 9.5 + k * 2.2 - f) + .035 * np.sin(U * 15 + 1.2) * (1 - .3 * k); x = U * (1 - .05 * k) + s * (.10 + .10 * np.sin(k * 4.0 - f + .6)); z = DZ - V_ * (1 - .022 * k * (1 + np.sin(k * 5 - f))) - .05 * (1 - (U / (CEN / 2)) ** 2) * (1 - k); return x, y - .05, z


if istek('sancak') or istek('sancak_ac'):
    o, U, V_ = kumas_yap(); PU = [(x, 0) for x in np.linspace(-CEN / 2, CEN / 2, 22)]; sac = []
    n_ = 60                                       # altın saçak: kuyruk boyunca püskül
    sc_ag = ag('sacak', [(0, 0, 0)] * (n_ * 4), [(i * 4, i * 4 + 1, i * 4 + 2, i * 4 + 3) for i in range(n_)], np.tile(np.array([[.60, .37, .085]]), (n_ * 4, 1)), np.full(n_ * 4, .3), mal=B_KUMAS, yumus=False)
    nv, nu = U.shape
    def yaz_kumas(x, y, z):
        P = np.c_[x.ravel(), y.ravel(), z.ravel()]; o.data.vertices.foreach_set('co', P.astype(np.float32).ravel()); o.data.update(); S = P.reshape(nv, nu, 3); V = []
        for i in range(n_):
            t = i / (n_ - 1) * (nu - 1); j = int(min(nu - 2, t)); p = S[-1, j] + (S[-1, j + 1] - S[-1, j]) * (t - j); yo = S[-1, j] - S[-8, j]; yo = yo / (np.linalg.norm(yo) + 1e-6); w = .0085; V += [p + (-w, 0, 0), p + (w, 0, 0), p + yo * .085 + (w * .7, .01 * math.sin(i), -.015), p + yo * .085 + (-w * .7, .01 * math.sin(i), -.015)]
        sc_ag.data.vertices.foreach_set('co', np.array(V, np.float32).ravel()); sc_ag.data.update()
    K.pisir('sancak', [o, sc_ag], 1.86, 1.86, dik=True, ppm=66, capa=(.80, 2.55), kare=16, fps=14, hazirla=lambda i: yaz_kumas(*dalgali(U, V_, i / 16 * math.tau)))
    def ac(i):                                    # üst çubukta sarılı bez aşağı boşanır, son karede dalgaya karışır
        s = (.14, .42, .74, .96, 1.06)[i] * CBOY; x, y, z = dalgali(U, V_ * 1.0, 0.0); k = np.clip(i / 5, 0, 1); y = y * k - .06 * (1 - k); fazla = np.maximum(0, V_ - s); r0 = .035 + .05 * np.clip((CBOY - s) / CBOY, 0, 1); a = fazla / r0; ic = V_ > s
        zz = np.where(ic, DZ - s - r0 * np.sin(np.minimum(a, 40)) * np.exp(-a * .02), z); yy = np.where(ic, -.06 - r0 * (1 - np.cos(np.minimum(a, 40)) * np.exp(-a * .02)), y); yaz_kumas(np.where(ic, U, x), yy, np.where(ic, zz, np.maximum(zz, DZ - s - .1)))
    K.pisir('sancak_ac', [o, sc_ag], 1.62, 1.86, dik=True, ppm=66, capa=(.80, 2.55), kare=5, hazirla=ac)

if istek('sancak_direk'):
    L = [don_yap([(.062, -.3), (.062, 1.0), (.057, 2.2), (.052, DZ + .16)], ahsap)]
    for z in (.42, 1.25, 1.95, 2.62): L.append(don_yap([(.05, z - .06), (.082, z - .045), (.090, z), (.082, z + .045), (.05, z + .06)], tunc))
    L.append(don_yap([(.067 + .007 * (j % 2), .80 + j * .024) for j in range(17)], deri)); c = don_yap([(.038, -CEN / 2 - .07), (.044, 0), (.038, CEN / 2 + .07)], ahsap); c.rotation_euler = (0, math.radians(90), 0); c.location = (0, -.05, DZ + .02); L.append(c)
    for s in (-1, 1):
        b = don_yap([(.002, -.09), (.05, -.06), (.066, 0), (.05, .06), (.028, .085), (.034, .11), (.002, .14)], altin); b.rotation_euler = (0, math.radians(90) * s, 0); b.location = (s * (CEN / 2 + .10), -.05, DZ + .02); L.append(b)
    for x in np.linspace(-.5, .5, 7): b = don_yap([(.030, -.022), (.043, -.02), (.046, 0), (.043, .02), (.030, .022)], altin, 16); b.rotation_euler = (0, math.radians(90), 0); b.location = (x, -.05, DZ + .02); L.append(b)
    L.append(don_yap([(.04, DZ + .10), (.085, DZ + .14), (.095, DZ + .19), (.060, DZ + .25), (.045, DZ + .30)], altin)); n = namlu([(.004, 0), (.045, -.10), (.105, -.26), (.11, -.32), (.05, -.46), (.034, -.52)], .036, celik); n.location.z = DZ + .78; L.append(n)
    a = namlu([(.02, .0), (.16, .02), (.19, .07), (.13, .05), (.05, .10)], .028, altin); a.location.z = DZ + .26; L.append(a)
    K.pisir('sancak_direk', L + [YER], 1.62, 3.25, dik=True, ppm=66, capa=(.81, 3.12))

if istek('kaide'):
    L = dagit(70, .46, 21, (.035, .15), .85, .08, .55); K.pisir('kaide', L + [YER], 1.25, .95, dik=True, ppm=66, capa=(.625, .52))

# ── Flama: hücumun hedefine saplanan mızrak ucu ve çatal kumaşı ───────────────────────────────────────────────────────
if istek('flama') or istek('flama_direk'):
    FE, FB, FZ = 1.42, .82, 2.62; nu, nv = 142, 82; u = np.linspace(0, 1, nu); q = np.linspace(-.5, .5, nv); U, Q = np.meshgrid(u, q); boy = FE * (1 - .30 * (1 - np.abs(Q) * 2)); X = U * boy; kn = np.minimum(np.minimum(X - .02, (.5 - np.abs(Q)) * FB), (boy - X) * .8); A = np.maximum(st(.028, .04, kn) * st(.10, .088, kn), 0.)
    x, y = X - .42, Q * FB; m = np.where((np.abs(y) < .03 + .5 * np.maximum(0, .0)) & (np.abs(x) < .24), 1., 0.); k1 = np.where((np.abs(x - y * 1.0) < .042) & (np.hypot(x, y) < .25), 1., 0.); k2 = np.where((np.abs(x + y * 1.0) < .042) & (np.hypot(x, y) < .25), 1., 0.); kab = np.where((np.abs(np.abs(y) - .115) < .02) & (np.abs(x + .115) < .06), 1., 0.); A = np.maximum(A, np.maximum(np.maximum(k1, k2), kab))
    g = gur(nv, nu, .1, 4, 1.2); rgb = (.45 + .03 * g)[..., None] * np.ones(3) * (1 - A[..., None]) + np.array([.64, .40, .095]) * A[..., None]; F = [(j * nu + i, j * nu + i + 1, (j + 1) * nu + i + 1, (j + 1) * nu + i) for j in range(nv - 1) for i in range(nu - 1)]; o = ag('flama', np.c_[X.ravel(), 0 * X.ravel(), FZ + Q.ravel() * FB], F, rgb.reshape(-1, 3), (A * .3).ravel(), mal=B_KUMAS); md = o.modifiers.new('k', 'SOLIDIFY'); md.thickness = .016; md.offset = 0
    def dalga(i):
        f = i / 12 * math.tau; k = X / FE; y = k ** .8 * (.17 * np.sin(k * 7.2 - f + Q * .7) + .06 * np.sin(k * 14 - 2 * f)); z = FZ + Q * FB * (1 - .10 * k) - .10 * k * k + .035 * k * np.sin(k * 6 - f + 1); o.data.vertices.foreach_set('co', np.c_[(.05 + X * (.955 - .03 * np.sin(f + k))).ravel(), y.ravel(), z.ravel()].astype(np.float32).ravel()); o.data.update()
    K.pisir('flama', [o], 1.62, 1.12, dik=True, ppm=66, capa=(.12, 2.42), kare=12, fps=15, hazirla=dalga)
    L = [don_yap([(.054, -.3), (.054, 1.2), (.047, 3.10)], ahsap)]
    for z in (.5, 1.4, FZ - FB / 2 - .06, FZ + FB / 2 + .06): L.append(don_yap([(.04, z - .045), (.072, z - .035), (.078, z), (.072, z + .035), (.04, z + .045)], tunc))
    n = namlu([(.004, 0), (.045, -.12), (.10, -.30), (.10, -.36), (.045, -.50), (.034, -.58)], .036, celik); n.location.z = 3.66; L.append(n); L.append(don_yap([(.034, 3.02), (.062, 3.07), (.05, 3.14), (.034, 3.18)], altin)); K.pisir('flama_direk', L + [YER], .50, 2.95, dik=True, ppm=66, capa=(.25, 2.80))

# ── Kazık: sancak alanının kenarında, tepesinde kor çanağı ─────────────────────────────────────────────────────────────
if istek('kazik'):
    L = [don_yap([(.075, -.2), (.070, .10), (.058, .30), (.052, .46), (.085, .52), (.125, .60), (.128, .64), (.10, .645), (.085, .61), (.002, .60)], tunc, 20)]
    for z in (.12, .34): L.append(don_yap([(.05, z - .03), (.088, z - .022), (.094, z), (.088, z + .022), (.05, z + .03)], altin, 20))
    k = tas_ag(.095, 5, 14, .2, 2); k.data.materials.clear(); k.data.materials.append(kor); k.location = (0, 0, .635); k.scale = (1, 1, .55); L.append(k); L += dagit(16, .20, 33, (.02, .055), .85, .3, .5); K.pisir('kazik', L + [YER], .52, .74, dik=True, ppm=78, capa=(.26, .58))

# ── Tehlike uyarısı: kızgın kaya dişi, kor yatağı, kor yarığı, kor ok; dost sınırı: tunç zincir ───────────────────────
# Kare boyları sayfadaki boş yerlere göre seçildi (oluk ve dis1 satırlarının sağı): sayfa 1024×2048'i aşmaz
if istek('kordis'):                               # yanık kaya kırığı: damarları tepesine kadar kızgın
    ug, L = dis_yap(23, 5, 1.32, .92, .50); D = dagit(46, .46, 171, (.03, .09), .8, .15, .8)
    K.pisir('kordis', L + D + [YER], 1.28, 1.90, dik=True, ppm=62, capa=(.64, 1.54), kare=5, hazirla=yonlu(ug, 9, 0, 0))


def kizgin(ad, E, B, uzak, zarf, tohum, gen=.15, dudak=.24, n=150, sar=0.0):
    """Yarılmış, kavrulmuş toprak: uzak(xx, yy) yarığın ortasına uzaklık (m), zarf(xx, yy) 0..1 yarığın kalınlığı. Dibinde kor, dudağında kalkık kabuk parçaları"""
    W, HH = round(E * 150), round(B * 150); X = (np.arange(W) + .5) / W * E - E / 2; Y = B / 2 - (np.arange(HH) + .5) / HH * B; xx, yy = np.meshgrid(X, Y); g1, g2, g3 = gur(HH, W, .16, tohum), gur(HH, W, .05, tohum + 1, 1.35), gur(HH, W, .34, tohum + 2)
    q = np.random.default_rng(tohum).uniform((-E / 2, -B / 2), (E / 2, B / 2), (int(E * B * 15), 2)); q = np.concatenate([q, q + (E, 0), q - (E, 0)]) if sar else q
    ds = np.full((3,) + xx.shape, 9.0)
    for a, b in q: ds[2] = np.hypot(xx + .06 * g2 - a, yy + .06 * g1 - b); ds.sort(0)
    ck = ds[1] - ds[0]; z = np.clip(zarf(xx, yy), 0, 1); d = np.abs(uzak(xx, yy) + (.045 * g1 + .022 * g2) * (.4 + z)); w = gen * z * (1 + .30 * g3) + 1e-3; ic = st(1.15, .55, d / w) * st(.04, .22, z)
    kab = np.exp(-((d - w - .13) / .15) ** 2) * z; yakin_ = st(.62, .12, d) * st(.05, .4, z); yar = st(.060, .008, ck) * yakin_ * (1 - ic); H = dudak * kab * (.75 + .5 * st(.02, .10, ck) + .32 * g1) - .30 * ic - .10 * yar + .022 * g2 + .03 * g1
    al = np.maximum(st(-.10, .22, (.44 * z ** .6 - d) * 1.1 + .13 * g1 + .07 * g2) * st(.02, .2, z), ic); al *= st(B / 2, B / 2 - .14, np.abs(yy))
    if not sar: al *= st(E / 2, E / 2 - .14, np.abs(xx))
    isi = np.clip(ic * (.30 + .52 * st(1.0, .05, d / w) + .15 * g1 + .10 * g2) + yar * st(.44, .05, d - w) * .55, 0, 1); rgb = karis(karis(TOPRAK2 * .8, TOPRAK3 * 1.35, .30 + .24 * g2 + H * 1.8), np.array([.019, .0078, .0045]), st(.42, .06, d - w)); L = []          # kavruk toprak kızıla çalar: karda griler karla örtülür (worldfx.js), bu koyu kalır
    k = (lambda a: np.concatenate([a[:, -60:], a, a[:, :60]], 1)) if sar else (lambda a: a); L.append(arazi(ad, k(H), k(rgb), k(al), k(np.where(isi > .03, .5 + .5 * isi, 0)), E * (W + 120) / W if sar else E, B))
    A = np.argwhere((kab > .35) & (al > .8)); rs = np.random.default_rng(tohum + 7)
    def yer(rn): i, j = A[rs.integers(len(A))]; return xx[i, j] + rn.gauss(0, .05), yy[i, j] + rn.gauss(0, .07), max(0, H[i, j]) * .8, 1.2
    serp(L, n, yer, (.022, .115), tohum + 3, .8, sar); K.pisir(ad, L, E, B, ppm=62)


for no, toh in enumerate((41, 57)):               # sınır boyunca aralıklı dizilen kor yatağı
    if istek(f'koryatak{no}'): kizgin(f'koryatak{no}', 2.6, 2.05, lambda x, y, t=toh: y - .13 * np.sin(x * 2.6 + t) - .05 * np.sin(x * 7 + t * 2), lambda x, y: (1 - np.abs(x / 1.24) ** 2.4), toh, .19, .27, 130)
if istek('korhat'):                               # mızrak yolunun ortasındaki yarık: x boyunca sarar
    kizgin('korhat', 3.2, 2.05, lambda x, y: y - .10 * np.sin(x / 3.2 * math.tau) - .06 * np.sin(x / 3.2 * math.tau * 3 + 1), lambda x, y: .80 + .20 * np.sin(x / 3.2 * math.tau * 2 + 2), 71, .15, .22, 150, 3.2)
if istek('korok'):                                # yolun yönü: ucu +x'e bakan kırık; kolları yolun kenarına kadar açılır
    def ok_uz(x, y): a, b = -.84, .86; t = np.clip(((x - .36) * a + np.abs(y) * b) / (a * a + b * b), 0, 1); return np.hypot(x - .36 - a * t, np.abs(y) - b * t)
    kizgin('korok', 1.4, 2.1, ok_uz, lambda x, y: st(1.0, .50, np.abs(y)) * .95 + .05, 83, .15, .22, 90)
if istek('zincir'):                               # sancak sınırı: kazıktan kazığa yerde yatan dövme zincir
    L = []; n = 11
    for i in range(n):
        x = (i - (n - 1) / 2) * .212; V, F = [], []
        for a in range(28):
            t = a / 28 * math.tau; cx, cy = max(-.075, min(.075, .14 * math.cos(t))) + .068 * math.cos(t), .082 * math.sin(t)
            for b in range(10): u = b / 10 * math.tau; V.append((cx + .034 * math.cos(u) * math.cos(t), cy + .034 * math.cos(u) * math.sin(t), .034 * math.sin(u)))
        for a in range(28):
            for b in range(10): F.append((a * 10 + b, (a + 1) % 28 * 10 + b, (a + 1) % 28 * 10 + (b + 1) % 10, a * 10 + (b + 1) % 10))
        me = bpy.data.meshes.new('halka'); me.from_pydata(V, [], F); me.update(); me.polygons.foreach_set('use_smooth', [True] * len(F)); me.materials.append(tunc if i % 2 else altin); o = bpy.data.objects.new('halka', me); sc.collection.objects.link(o)
        o.location = (x, .055 * math.sin(x * 3.1), .05); o.rotation_euler = ((.95 if i % 2 else -.42), 0, .17 * math.cos(x * 3.1)); L.append(o)
    K.pisir('zincir', L, 2.4, .5, ppm=78)
print('KUS_YER BITTI')
