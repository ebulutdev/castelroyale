# Yetenek nişanının parçaları (client/js/scene/nisan.js): dövme çelik mızrak ucu, kor yarık, ezilmiş toprak, dövme ok, mühür, sınır nesneleri (kalkan, kandil, toprak dilimi, kazık), tuğ, sancak, rakam.
#   blender -b -P art/fx/kab_nisan.py -- [yalnız bu parçalar]     sonra     python art/fx/kab_nisan.py
# Şerit parçalar (oluk, toprak) x'te DÖNEMLİDİR: resim dönemden geniştir, kod yalnız ortadaki bir dönemi kullanır (nisan.js → SERIT).
import math, os, sys
BURA = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, BURA)
import kabartma as K
if K.bpy is None:
    from PIL import Image
    kaydet = Image.Image.save                               # iki resim birlikte 450 KB'ı aşmasın: kalite 80 ve 76 (90-95 ile oyunda gözle fark yok)
    Image.Image.save = lambda im, yol, **a: kaydet(im, yol, **{**a, 'quality': 80 if im.mode == 'RGBA' else 76, **({'alpha_quality': 85} if im.mode == 'RGBA' else {})})
    K.paketle('nisan', 1024, 86); sys.exit()
import bpy
import numpy as np
from mathutils import Vector, Matrix
from mathutils.bvhtree import BVHTree
sc = K.sahne('nisan')
TAU = math.tau
ss = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))
istek = lambda *a: not K.ISTEK or any(x in K.ISTEK for x in a)

# ================================================================ gürültü ve çatlak (numpy)


def deger(x, y, px=0, tohum=0):
    """Kafes gürültüsü 0..1; px > 0: x'te px dönemli"""
    r = np.random.default_rng(tohum); T = r.random((257, 257)); i, j = np.floor(x).astype(int), np.floor(y).astype(int); f, g = x - i, y - j
    f, g = f * f * f * (f * (f * 6 - 15) + 10), g * g * g * (g * (g * 6 - 15) + 10); m = px or 256; a, b, c, d = i % m, (i + 1) % m, j % 256, (j + 1) % 256
    return (T[a, c] * (1 - f) + T[b, c] * f) * (1 - g) + (T[a, d] * (1 - f) + T[b, d] * f) * g


def fbm(x, y, sik, L=0, kat=4, tohum=0, sert=.52):
    """sik: metrede düğüm. L > 0: x'te L metre dönemli (sik·L tam sayı olmalı)"""
    s, a, n = 0, 1, 0
    for k in range(kat): s = s + a * deger(x * sik * 2 ** k, y * sik * 2 ** k + 17 * k, round(L * sik * 2 ** k), tohum + k); n += a; a *= sert
    return s / n


def parcali(x, y, P, tasma=0):
    """Çokgen parçalar: en yakın iki çekirdek → (kenara uzaklık, parça no). P: (n, 2)"""
    d1 = np.full(x.shape, 9e9); d2 = d1.copy(); i1 = np.zeros(x.shape, int); i2 = i1.copy()
    for i, (a, b) in enumerate(P):
        d = (x - a) ** 2 + (y - b) ** 2; yk = d < d1; ar = ~yk & (d < d2)
        d2 = np.where(yk, d1, np.where(ar, d, d2)); i2 = np.where(yk, i1, np.where(ar, i, i2)); d1 = np.where(yk, d, d1); i1 = np.where(yk, i, i1)
    A, B = P[i1], P[i2]; return (d2 - d1) / (2 * np.maximum(1e-3, np.hypot(A[..., 0] - B[..., 0], A[..., 1] - B[..., 1]))), i1


def cizgi(x, y, Q, L=0):
    """Kırık çizgilere uzaklık. Q: [(noktalar, yarı en başta, sonda)]. L: x dönemi. Döner: (uzaklık / yarı en) en küçüğü"""
    O = np.full(x.shape, 9e9)
    for N, w0, w1 in Q:
        N = np.asarray(N, float); u = np.r_[0, np.cumsum(np.hypot(*np.diff(N, axis=0).T))]; u /= u[-1]
        for kay in ((-L, 0, L) if L else (0,)):
            for i in range(len(N) - 1):
                (a, b), (c, d) = N[i] + [kay, 0], N[i + 1] + [kay, 0]; l2 = (c - a) ** 2 + (d - b) ** 2 + 1e-9; t = np.clip(((x - a) * (c - a) + (y - b) * (d - b)) / l2, 0, 1)
                w = w0 + (w1 - w0) * (u[i] + (u[i + 1] - u[i]) * t); O = np.minimum(O, np.hypot(x - a - t * (c - a), y - b - t * (d - b)) / np.maximum(w, .004))
    return O


def gezgin(a, b, n, sapma, r):
    """a'dan b'ye titrek yol"""
    t = np.linspace(0, 1, n)[:, None]; a, b = np.array(a, float), np.array(b, float); yan = np.array([-(b - a)[1], (b - a)[0]]) / (np.hypot(*(b - a)) + 1e-9); return a + (b - a) * t + yan * (r.normal(0, sapma, n) * np.sin(np.pi * np.clip(t[:, 0] * 1.2, 0, 1)))[:, None]


# ================================================================ malzeme

def boyali():
    """Rengi, kapsaması ve ısısı köşeden gelen yüzey (toprak)"""
    m = bpy.data.materials.new('boyali'); m.use_nodes = True; n, l = m.node_tree.nodes, m.node_tree.links; b = n['Principled BSDF']; b.inputs['Roughness'].default_value = .95
    a = n.new('ShaderNodeAttribute'); a.attribute_name = 'renk'; l.new(a.outputs['Color'], b.inputs['Base Color']); l.new(a.outputs['Alpha'], b.inputs['Alpha'])
    geo = n.new('ShaderNodeNewGeometry'); v = n.new('ShaderNodeVectorMath'); v.operation = 'MULTIPLY_ADD'; v.inputs[1].default_value = v.inputs[2].default_value = (.5, .5, .5); l.new(geo.outputs['Normal'], v.inputs[0])
    e = n.new('ShaderNodeEmission'); e.name = 'NRM'; l.new(v.outputs[0], e.inputs['Color'])
    q = n.new('ShaderNodeAttribute'); q.attribute_name = 'maske'; f = n.new('ShaderNodeEmission'); f.name = 'MSK'; l.new(q.outputs['Fac'], f.inputs['Color'])
    return m


def kizgin(ad, x0=None, x1=None, guc=1.0):
    """Ocaktan yeni çıkmış demir: üst yüzü sarıya çalan turuncu, kenarı koyu kızıl, yer yer tufal. x0 → x1: ısının nesnenin x'i boyunca artışı"""
    m = bpy.data.materials.new(ad); m.use_nodes = True; n, l = m.node_tree.nodes, m.node_tree.links; b = n['Principled BSDF']; b.inputs['Roughness'].default_value = .7
    tc, geo = n.new('ShaderNodeTexCoord'), n.new('ShaderNodeNewGeometry'); g = n.new('ShaderNodeTexNoise'); g.inputs['Scale'].default_value = 7; g.inputs['Detail'].default_value = 6; l.new(tc.outputs['Object'], g.inputs['Vector'])
    ny = n.new('ShaderNodeSeparateXYZ'); l.new(geo.outputs['Normal'], ny.inputs[0])
    def islem(o, a, c, d=None):
        q = n.new('ShaderNodeMath'); q.operation = o
        for i, s in enumerate((a, c, d)):
            if s is None: continue
            if isinstance(s, (int, float)): q.inputs[i].default_value = s
            else: l.new(s, q.inputs[i])
        return q.outputs[0]
    ust = islem('POWER', islem('MAXIMUM', ny.outputs[2], 0.0), 1.6); kar = islem('MULTIPLY_ADD', g.outputs['Fac'], 1.7, -.22); isi = islem('MULTIPLY', ust, kar)
    if x0 is not None:
        sx = n.new('ShaderNodeSeparateXYZ'); l.new(tc.outputs['Object'], sx.inputs[0]); mr = n.new('ShaderNodeMapRange'); mr.inputs[1].default_value, mr.inputs[2].default_value = x0, x1; l.new(sx.outputs[0], mr.inputs[0]); isi = islem('MULTIPLY', isi, mr.outputs[0])
    isi = islem('MINIMUM', islem('MULTIPLY', isi, guc), 1.0)
    r = n.new('ShaderNodeValToRGB'); E = r.color_ramp.elements; E[0].position, E[0].color = 0, (.030, .014, .010, 1); E[1].position, E[1].color = 1, (1, .50, .12, 1)
    for p, c in ((.20, (.20, .010, .003, 1)), (.42, (.72, .060, .005, 1)), (.70, (1, .23, .018, 1))): E.new(p).color = c
    l.new(isi, r.inputs[0]); l.new(r.outputs[0], b.inputs['Base Color'])
    v = n.new('ShaderNodeVectorMath'); v.operation = 'MULTIPLY_ADD'; v.inputs[1].default_value = v.inputs[2].default_value = (.5, .5, .5)
    u = n.new('ShaderNodeBump'); u.inputs['Distance'].default_value = .02; l.new(g.outputs['Fac'], u.inputs['Height']); l.new(u.outputs['Normal'], v.inputs[0]); l.new(u.outputs['Normal'], b.inputs['Normal'])
    e = n.new('ShaderNodeEmission'); e.name = 'NRM'; l.new(v.outputs[0], e.inputs['Color'])
    f = n.new('ShaderNodeEmission'); f.name = 'MSK'; l.new(islem('MULTIPLY_ADD', isi, .5, .5), f.inputs['Color'])
    return m


CELIK = K.malz('celik', (.36, .40, .46), metal=1, leke=.5, olcek=6, pas=.018, pas_olcek=12, renk2=(.13, .15, .18)); KESKIN = K.malz('keskin', (.86, .89, .94), metal=1, leke=.10, pas=.003)
KOYU = K.malz('koyu', (.050, .044, .042), metal=.6, leke=.5, pas=.016, pas_olcek=12); TUNC = K.malz('tunc', (.40, .185, .036), metal=1, leke=.5, olcek=7, pas=.020, pas_olcek=11, renk2=(.115, .048, .012))
ALTIN = K.malz('altin', (.80, .43, .070), metal=1, leke=.4, olcek=9, pas=.008, pas_olcek=18, renk2=(.36, .16, .03)); DERI = K.malz('deri', (.105, .048, .022), leke=.45, pas=.012, pas_olcek=34); KUMAS = K.malz('kumas', (.60, .60, .60), leke=.12, pas=.010, pas_olcek=60)
AHSAP = K.malz('ahsap', (.20, .115, .055), leke=.5, pas=.014, pas_olcek=26); FILDISI = K.malz('fildisi', (.96, .74, .36), metal=.6, leke=.12, pas=.003); MINE = K.malz('mine', (.50, .50, .50), metal=.5, leke=.30, olcek=5, pas=.010, pas_olcek=10); PARLAK = K.malz('parlak', (.74, .74, .74), isi=.62, leke=.22, olcek=5, pas=.008, pas_olcek=10); TAS = K.malz('tas', (.23, .21, .185), leke=.5, pas=.02, pas_olcek=12); YER = boyali()

# ================================================================ biçim araçları


def _bagla(ad, me, m, yumusak=None):
    o = bpy.data.objects.new(ad, me); sc.collection.objects.link(o)
    if m: me.materials.append(m)
    if yumusak is not None:
        for p in me.polygons: p.use_smooth = yumusak
    return o


def levha(P, kalin, pah, m, z=0.0, delik=None, res=3):
    """Pahlı dökme levha; P çevre (metre), delik: iç çevreler"""
    c = bpy.data.curves.new('l', 'CURVE'); c.dimensions, c.fill_mode, c.extrude, c.bevel_depth, c.bevel_resolution = '2D', 'BOTH', kalin, pah, res
    for Q in [P] + list(delik or []):
        s = c.splines.new('POLY'); s.points.add(len(Q) - 1); s.use_cyclic_u = True
        for q, (x, y) in zip(s.points, Q): q.co = (x, y, 0, 1)
    o = _bagla('levha', c, m); o.location.z = z; return o


def cubuk(P, r, m, kapali=False, res=4, yaricap=None):
    """Noktalardan geçen yuvarlak çubuk"""
    c = bpy.data.curves.new('c', 'CURVE'); c.dimensions, c.bevel_depth, c.bevel_resolution, c.use_fill_caps = '3D', r, res, True
    s = c.splines.new('POLY'); s.points.add(len(P) - 1); s.use_cyclic_u = kapali; s.use_smooth = True
    for i, (q, p) in enumerate(zip(s.points, P)): q.co = (*p, 1); q.radius = yaricap[i] if yaricap is not None else 1
    return _bagla('cubuk', c, m)


def kure(x, y, z, r, m, sz=1.0, bol=20):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=bol, ring_count=bol // 2, radius=r, location=(x, y, z)); o = bpy.context.object; o.scale.z = sz; o.data.materials.append(m)
    for p in o.data.polygons: p.use_smooth = True
    return o


def silindir(x, y, z0, z1, r0, r1, m, n=20):
    bpy.ops.mesh.primitive_cone_add(vertices=n, radius1=r0, radius2=r1, depth=z1 - z0, location=(x, y, (z0 + z1) / 2)); o = bpy.context.object; o.data.materials.append(m)
    for p in o.data.polygons: p.use_smooth = len(p.vertices) == 4
    return o


def ag(V, F, m, yumusak=True):
    me = bpy.data.meshes.new('ag'); me.from_pydata([tuple(map(float, v)) for v in V], [], [tuple(map(int, f)) for f in F]); return _bagla('ag', me, m, yumusak)


def donmus(o, aci=0.0, x=0.0, y=0.0, z=None, b=1.0):
    o.rotation_euler.z += aci; c, s = math.cos(aci), math.sin(aci); X, Y = o.location.x * b, o.location.y * b; o.location.x, o.location.y = x + c * X - s * Y, y + s * X + c * Y; o.scale = [q * b for q in o.scale]
    if z is not None: o.location.z += z
    return o


def cokgen(n, r, bas=0.0): return [(r * math.cos(bas + i / n * TAU), r * math.sin(bas + i / n * TAU)) for i in range(n)]
def ayna_(P): return P + [(x, -y) for x, y in P[::-1] if abs(y) > 1e-6]


def arazi(x0, x1, y0, y1, adim, fn, taban=-.6):
    """Yükseklik alanı. fn(X, Y) → (Z, renk[3], maske, kapsama)"""
    nx, ny = int((x1 - x0) / adim) + 1, int((y1 - y0) / adim) + 1; X, Y = np.meshgrid(np.linspace(x0, x1, nx), np.linspace(y0, y1, ny)); Z, R, M, A = fn(X, Y)
    me = bpy.data.meshes.new('arazi'); i = np.arange(nx * ny).reshape(ny, nx); q = np.stack([i[:-1, :-1], i[:-1, 1:], i[1:, 1:], i[1:, :-1]], -1).reshape(-1, 4)
    me.vertices.add(nx * ny); me.vertices.foreach_set('co', np.stack([X, Y, Z], -1).ravel()); me.loops.add(q.size); me.loops.foreach_set('vertex_index', q.ravel()); me.polygons.add(len(q)); me.polygons.foreach_set('loop_start', np.arange(len(q)) * 4)
    me.update(calc_edges=True); me.shade_smooth()
    a = me.attributes.new('renk', 'FLOAT_COLOR', 'POINT'); a.data.foreach_set('color', np.concatenate([np.clip(np.stack(R, -1), 0, 1), np.clip(A, 0, 1)[..., None]], -1).astype('f4').ravel()); b = me.attributes.new('maske', 'FLOAT', 'POINT'); b.data.foreach_set('value', M.astype('f4').ravel())
    return _bagla('arazi', me, YER)


def karis(a, b, t): return [p * (1 - t) + q * t for p, q in zip(a, b)]


def kor_boya(R, isi):
    """Toprak rengine korun rengi: kızıl kenar → turuncu → sarı çekirdek"""
    R = karis(R, (.34, .022, .006), ss(.02, .22, isi)); R = karis(R, (.92, .13, .014), ss(.20, .48, isi)); R = karis(R, (1, .36, .05), ss(.45, .75, isi)); return karis(R, (1, .70, .28), ss(.78, 1, isi))


TOPRAK, YANIK, ACIK = (.100, .052, .022), (.016, .010, .007), (.250, .150, .072)


def toprak_rengi(n, z, koyu=1.0):
    """Nem ve yükseklik: çukur koyu, sırt açık"""
    R = karis(tuple(c * .45 * koyu for c in TOPRAK), tuple(c * koyu for c in TOPRAK), np.clip(n * 1.5 - .2, 0, 1)); return karis(R, tuple(c * koyu for c in ACIK), np.clip(z * 6, 0, .8) * (.4 + .8 * n))


# ================================================================ mızrak ucu: dövme çelik, kanatlı, sırtlı; ortasında kor oluk, tunç bilezik
def namlu(X, W, H, m0, m1, kor=None):
    """Dört yüzlü namlu: X istasyonlar, W yarı en, H sırt yüksekliği"""
    V, F, n = [], [], 7
    for x, w, h in zip(X, W, H):
        for y, z in ((-1, .012), (-.70, h * .50), (-.13, h * .93), (0, h * (.62 if kor else 1.0)), (.13, h * .93), (.70, h * .50), (1, .012)): V.append((x, y * w, z))
    for i in range(len(X) - 1):
        for j in range(n - 1): F.append((i * n + j, (i + 1) * n + j, (i + 1) * n + j + 1, i * n + j + 1))
    o = ag(V, F, m0, False); o.data.materials.append(m1)
    for k, p in enumerate(o.data.polygons):
        j = k % (n - 1); p.material_index = 1 if j in (0, n - 2) else 0
    return o


if istek('uc'):
    X = np.array([-.18, -.10, .02, .12, .24, .40, .58, .76, .90, 1.0]); W = np.array([.085, .15, .285, .315, .300, .250, .185, .110, .045, .004]); H = np.array([.10, .115, .135, .135, .13, .12, .10, .075, .045, .012])
    P = [namlu(X, W, H, CELIK, KESKIN, kor=True)]
    kz = kizgin('uc_kor', -.05, .35, 1.25); P.append(cubuk([(x, 0, z) for x, z in ((.0, .100), (.2, .098), (.45, .086), (.66, .070))], .030, kz, yaricap=[.6, 1.15, .9, .2]))
    for s in (1, -1): P.append(levha([(-.30, .05 * s), (-.20, .05 * s), (-.16, .10 * s), (-.19, .30 * s), (-.27, .37 * s), (-.38, .36 * s), (-.33, .28 * s), (-.33, .12 * s)], .022, .020, CELIK, .07))      # kanatlar: arkaya dönük, uç ok gibi okunur
    P.append(cubuk([(-.74, 0, .085), (-.45, 0, .09), (-.10, 0, .10)], .085, CELIK, yaricap=[.80, .95, .70]))
    for x, r in ((-.70, .098), (-.63, .098), (-.36, .112), (-.29, .112), (-.10, .088)): P.append(cubuk([(x - .022, 0, .088), (x + .022, 0, .088)], r, TUNC))
    K.pisir('uc', P, 1.86, .84, ppm=108, capa=(.80, .42))

# ================================================================ hücum oku: demir gövdeye dövülmüş iki yamaçlı kanat; yamaçlarda oluklu koyu mine, sırtta aşınmış tunç, kenarda dövme bilezik
MINE2 = K.malz('mine2', (.56, .56, .56), metal=.45, leke=.55, olcek=5.5, pas=.022, pas_olcek=9, renk2=(.22, .22, .22)); ASINMIS = K.malz('asinmis', (.74, .42, .10), metal=1, leke=.5, olcek=11, pas=.010, renk2=(.34, .15, .03)); DEMIR = K.malz('demir', (.030, .038, .054), metal=.5, leke=.4, pas=.014, pas_olcek=12)


def kanat(on, sirt, arka, h, kenar, yiv, nu=150, nv=56, tohum=1):
    """İki kollu dövme çatal. on, sirt, arka: ((x0, 0), (x1, y1)) kenar çizgileri; yamaçlar sırttan iki yana iner. yiv: minedeki oyma oluk sayısı"""
    V, F, M = [], [], []; r = np.random.default_rng(tohum)
    for s in (1, -1):
        u, v = np.meshgrid(np.linspace(0, 1, nu + 1), np.linspace(-1, 1, nv + 1)); d = np.abs(v); L = lambda q: (q[0][0] + (q[1][0] - q[0][0]) * u, q[1][1] * u)
        (ax, ay), (bx, by), (cx, cy) = L(on), L(sirt), L(arka); X = np.where(v < 0, bx + (ax - bx) * d, bx + (cx - bx) * d); Yy = np.where(v < 0, by + (ay - by) * d, by + (cy - by) * d)
        cekic = fbm(X * 1.0 + 9, Yy + 9 * s + 20, 9, 0, 3, 201 + tohum); en = kenar * (1 + .25 * (cekic - .5)); kasa = (d > 1 - en) | (u > 1 - en * .55); ustu = (d < .085 + .10 * (cekic - .42)); oluk = np.abs(((u * yiv + d * .85) % 1) - .5); ic = ~kasa & ~ustu
        Z = .030 + h * (1 - d) ** .82 * (1 - .22 * u); Z = np.where(kasa, .070 + h * .10 + .035 * np.sin(np.clip((d - (1 - en)) / en, 0, 1) * np.pi) + .020 * cekic, Z); Z = np.where(ic, Z - .030 - .026 * (1 - ss(.02, .16, oluk)) + .012 * (cekic - .5), Z); Z = np.where(d > .985, .0, Z); Z = np.where(u > .995, .0, Z)
        o = len(V); V += list(np.stack([X, s * Yy, Z], -1).reshape(-1, 3)); w = nu + 1
        q = lambda A: (A[:-1, :-1] + A[1:, 1:]) / 2 > .5
        KA, US = q(kasa * 1.0), q((ustu | (ic & (d < .30) & (cekic > .66)) | (ic & (cekic > .76))) * 1.0)               # aşınma: sırtta ve yer yer minede altından tunç görünür
        for j in range(nv):
            for i in range(nu): k = o + j * w + i; F.append((k, k + 1, k + 1 + w, k + w)[::s]); M.append(1 if KA[j, i] else 2 if US[j, i] else 0)
    g = ag(V, F, MINE2); g.data.materials.append(TUNC); g.data.materials.append(ASINMIS)
    for p, m in zip(g.data.polygons, M): p.material_index = m
    return g


if istek('ok'):
    P = [levha([(.83, 0), (.05, 1.00), (-.62, 1.00), (-.05, 0), (-.62, -1.00), (.05, -1.00)], .02, .05, DEMIR, .0), kanat(((.76, 0), (.01, .94)), ((.40, 0), (-.235, .94)), ((.03, 0), (-.50, .94)), .26, .19, 7)]
    P += [namlu(np.array([.30, .40, .56, .74, 1.02]), np.array([.13, .27, .30, .21, .004]), np.array([.30, .34, .35, .28, .08]), TUNC, ALTIN), kure(.52, 0, .355, .062, ALTIN, .7), levha([(.33, -.15), (.40, -.12), (.40, .12), (.33, .15), (.27, 0)], .15, .02, TUNC, .10)]
    P += [kure(-.235 + .03, s * .885, .20, .055, ALTIN, .7) for s in (1, -1)]
    K.pisir('ok', P, 1.78, 2.14, ppm=88, capa=(.68, 1.07))

if istek('okcuk'):                                          # asker akını: aynı dövme çatal, daha tok
    P = [levha([(.58, 0), (.07, .60), (-.46, .60), (-.07, 0), (-.46, -.60), (.07, -.60)], .02, .045, DEMIR, .0), kanat(((.52, 0), (.03, .55)), ((.235, 0), (-.165, .55)), ((-.02, 0), (-.375, .55)), .22, .20, 5, 110, 48, 2)]
    P += [namlu(np.array([.10, .20, .32, .44, .66]), np.array([.09, .17, .19, .13, .004]), np.array([.24, .28, .28, .22, .07]), CELIK, KESKIN), kure(.27, 0, .285, .040, ALTIN, .7)]
    K.pisir('okcuk', P, 1.24, 1.30, ppm=92, capa=(.52, .65))

# ================================================================ mızrağın yolu: ortası kızgın yarık, iki yanda savrulmuş toprak sırt (tam ±0,9 m), öne bakan yan çatlaklar
if istek('oluk'):
    L = 3.0; r = np.random.default_rng(8); xs = np.linspace(0, L, 11); ym = np.r_[0, r.normal(0, .085, 9), 0]; Q = [(np.stack([xs, ym], 1), .070, .070)]
    for x, s, u in ((.15, 1, .74), (.52, -1, .50), (.95, -1, .80), (1.18, 1, .44), (1.62, 1, .82), (2.05, -1, .62), (2.38, 1, .56), (2.72, -1, .78)):          # ">" yönünde açılır: yol nereye gittiğini söyler
        bas = (x, np.interp(x, xs, ym)); son = (x - u * r.uniform(.75, 1.25), s * u); G = gezgin(bas, son, 8, .050, r); Q.append((G, .052, .005)); Q.append((gezgin(G[4], (G[4][0] - r.uniform(.05, .30), s * min(.86, abs(G[4][1]) + r.uniform(.20, .34))), 5, .03, r), .026, .004))
    def fn(x, y):
        n, n2 = fbm(x, y, 3, L, 5, 3), fbm(x, y, 11, L, 3, 9); w = np.abs(y) + (fbm(x, y, 2, L, 4, 21) - .5) * .34; d = cizgi(x + (n - .5) * .10, y + (n2 - .5) * .05, Q, L); kesek = fbm(x, y, 6, L, 3, 31)
        sirt = np.exp(-((w - .93) / .13) ** 2); z = -.14 * (1 - ss(.40, .88, w)) + sirt * (.02 + .52 * np.clip(kesek - .30, 0, 1) ** 1.3) + (n - .5) * .16 + (n2 - .5) * .055; yar = 1 - ss(.35, 1.3, d); z = z - .30 * yar - .07 * np.exp(-d * .5)
        isi = np.clip(1.15 - d * .60, 0, 1) * (.72 + .56 * n2) * (1 - ss(.45, .85, np.abs(y)) * .7); R = toprak_rengi(n, z + .03); R = karis(R, YANIK, np.clip(1.10 - w * .95, 0, .92) * (.65 + .6 * n)); R = karis(R, YANIK, np.clip(1 - d * .30, 0, .8)); R = kor_boya(R, isi)
        A = 1 - ss(.96, 1.14, w + (kesek - .5) * .62); return z, R, np.where(isi > .03, .5 + .5 * isi, 0), A
    K.pisir('oluk', [arazi(-.32, L + .32, -1.3, 1.3, .0105, fn)], L + .6, 2.5, ppm=84, capa=(.3, 1.25))

# ================================================================ yarma yolu: çiğnenmiş toprak, nal izleri, iki yana savrulan çim keseği (tam ±1,62 m)
if istek('toprak'):
    L = 4.0; r = np.random.default_rng(12); NAL = [(x, y, r.uniform(-.35, .35), g) for x, y, g in ((.25, -.88, 1), (.60, -.52, .7), (.95, .62, 1), (1.42, .95, .6), (1.60, -.22, 1), (2.05, -1.02, .8), (2.38, .30, .75), (2.72, .78, 1), (3.05, -.58, 1), (3.50, .12, .65), (3.72, 1.04, .8))]
    def fn(x, y):
        n, n2 = fbm(x * .5, y * 1.5, 4, L * .5, 5, 41), fbm(x, y, 10, L, 3, 47); w = np.abs(y) + (fbm(x, y, 1.5, L, 4, 51) - .5) * .50; kesek = fbm(x, y, 3.5, L, 4, 61); iri = fbm(x, y, 2, L, 3, 67); sirt = np.exp(-((w - 1.56) / .22) ** 2); tekne = 1 - ss(.98, 1.50, w)
        z = -.22 * tekne + sirt * (.05 + 1.05 * np.clip(kesek - .27, 0, 1) ** 1.25) + (n - .5) * .26 * (.35 + .65 * tekne) + (iri - .5) * .22 + (n2 - .5) * .09; iz = np.zeros_like(x); kab = iz.copy()
        for a, b, q, g in NAL:
            for kay in (-L, 0, L):
                X, Y = x - a - kay, y - b; X, Y = X * math.cos(q) + Y * math.sin(q), Y * math.cos(q) - X * math.sin(q); b_ = .92 + .35 * (g - .6); X, Y = X / b_, Y / b_; X = np.where(X < 0, X * .62, X * .90); rr = np.hypot(X, Y); ac = np.abs(np.arctan2(Y, X)); hal = np.exp(-((rr - .150) / .046) ** 2) * (1 - ss(2.0, 2.7, ac)); iz = np.maximum(iz, g * np.maximum(hal, (1 - ss(.14, .22, rr)) * .40)); kab = np.maximum(kab, g * np.exp(-((rr - .265) / .055) ** 2))
        for yy, g in ((-.60, .10), (.58, .11), (1.12, .07), (-1.16, .07)): z = z - .13 * np.exp(-((y - yy - (deger(x * 1.5, x * 0, round(L * 1.5), 71) - .5) * .30) / g) ** 2) * tekne
        z = z - .26 * iz + .055 * kab; R = toprak_rengi(n * .5 + iri * .35, z * .4 + .02, .74); R = karis(R, tuple(c * 1.15 for c in ACIK), np.clip(sirt * ss(.36, .62, kesek) * .85 + kab * .22, 0, 1)); R = karis(R, (.010, .006, .004), np.clip(iz * 1.1, 0, .9)); ot = np.exp(-((w - 1.76) / .13) ** 2) * ss(.40, .56, kesek + (n2 - .5) * .4); R = karis(R, (.062, .074, .016), ot * .9)
        A = 1 - ss(1.70, 1.90, w + (kesek - .5) * 1.05); return z, R, np.zeros_like(x), A
    K.pisir('toprak', [arazi(-.36, L + .36, -2.15, 2.15, .0135, fn)], L + .6, 4.2, ppm=60, capa=(.3, 2.1))

# ================================================================ kıyametin sınırı: yerden fırlamış kaya dişleri (4 ayrı küme) ve aralarındaki kor yatağı (2 ayrı parça, +x dışarı). Halka bunlardan aralıklı kurulur
def dis_kaya(x, y, r0, boy, yat, yon, r, sicak):
    """Kırık kaya levhası: yassı, köşeli, tepesi eğri kopmuş; yon'e doğru yat kadar eğik. Yüzü katman ve çatlak taşır; kor yalnız dibinde ve çatlağın içindedir"""
    n = 6; f0 = r.random() * TAU; ac = [f0 + (i + r.uniform(-.30, .30)) / n * TAU for i in range(n)]; gen = r.uniform(.74, 1.16, n); kop = r.random() * TAU; V, F = [], []; T = (0, .34, .70, 1.0); G = (1.10, .98 + r.uniform(-.06, .10), .70 + r.uniform(-.10, .12), .34 + r.uniform(-.08, .10))
    for t, g in zip(T, G):
        for i in range(n):
            q = r0 * g * gen[i] * (1 + r.uniform(-.10, .10)); X, Yy = math.cos(ac[i]) * q * 1.18, math.sin(ac[i]) * q * .74; Z = -.10 + (boy + .10) * t; V.append((X, Yy, Z - (t == 1.0) * boy * .30 * (.5 - .5 * math.cos(ac[i] - kop)) - (0 < t < 1) * r.uniform(-.05, .05) * boy))
    for j in range(len(T) - 1):
        for i in range(n): a_, b_ = j * n + i, j * n + (i + 1) % n; F.append((a_, b_, b_ + n, a_ + n))
    F.append(tuple((len(T) - 1) * n + i for i in range(n))); o = ag(V, F, YER, False); bpy.context.view_layer.objects.active = o
    m = o.modifiers.new('p', 'BEVEL'); m.width, m.segments = r0 * .07, 1; m = o.modifiers.new('u', 'TRIANGULATE'); m = o.modifiers.new('s', 'SUBSURF'); m.subdivision_type = 'SIMPLE'; m.levels = m.render_levels = 4
    dg = bpy.context.evaluated_depsgraph_get(); me = bpy.data.meshes.new_from_object(o.evaluated_get(dg)); o.modifiers.clear(); o.data = me; k = len(me.vertices); Q = np.empty(k * 3, 'f4'); me.vertices.foreach_get('co', Q); Q = Q.reshape(-1, 3).astype(float); N = np.empty(k * 3, 'f4'); me.vertices.foreach_get('normal', N); N = N.reshape(-1, 3)
    tk = r.uniform(0, 40); e = Q[:, 0] + Q[:, 1] * .8 + tk + 3; h = Q[:, 2] + 5; n1, n2 = fbm(e, h, 4, 0, 4, 401), fbm(e, h, 14, 0, 3, 409); kat = np.abs(((h + (n1 - .5) * .16 + e * .22) * 5.5) % 1 - .5); cat = np.abs(fbm(e, h * .45, 3.2, 0, 3, 419) - .5)
    Q += N * ((n1 - .5) * .10 + (n2 - .5) * .035 - .030 * (1 - ss(.02, .10, kat)) - .045 * (1 - ss(.006, .030, cat)))[:, None] * (r0 / .25); z = np.maximum(Q[:, 2], 0); t = np.clip(z / boy, 0, 1)
    isi = np.clip((1 - z / (.15 * sicak)) * ss(.36, .66, n2 * .6 + n1 * .5), 0, 1) * .50; isi = np.maximum(isi, (1 - ss(.004, .024, cat)) * np.clip(1 - z / (.52 * boy * sicak), 0, 1) * .95)
    R = karis((.030, .026, .025), (.135, .118, .100), np.clip(t * 1.1 + (n1 - .5) * .9, 0, 1)); R = karis(R, (.235, .205, .165), np.clip(ss(.45, 1, t) * ss(.42, .62, n2 + n1 * .3 - .1), 0, .8)); R = karis(R, (.018, .014, .012), np.clip((1 - ss(.02, .09, kat)) * .6 + (1 - ss(.010, .05, cat)) * .8, 0, .9)); R = kor_boya(R, isi)
    kay = yat * boy * t ** 1.2; Q[:, 0] += x + math.cos(yon) * kay; Q[:, 1] += y + math.sin(yon) * kay; me.vertices.foreach_set('co', Q.astype('f4').ravel())
    me.attributes.new('renk', 'FLOAT_COLOR', 'POINT').data.foreach_set('color', np.concatenate([np.clip(np.stack(R, -1), 0, 1), np.ones((k, 1))], -1).astype('f4').ravel()); me.attributes.new('maske', 'FLOAT', 'POINT').data.foreach_set('value', np.where(isi > .03, .5 + .5 * isi, 0).astype('f4'))
    for q in me.polygons: q.use_smooth = False
    me.update(); return o


if istek('dis'):
    KUME = []
    for no, D in enumerate((((-.30, .10, .22, .74, -.5), (.06, .02, .27, 1.12, .2), (.36, -.08, .19, .60, .8), (-.10, -.26, .15, .34, -.4), (.24, -.30, .11, .24, .6)),
                            ((-.18, .06, .28, .92, -.3), (.24, .10, .21, .70, .7), (-.44, -.12, .15, .40, -.9), (.10, -.24, .17, .42, .3)),
                            ((-.36, .04, .18, .58, -.8), (-.05, .12, .22, .84, -.1), (.28, .02, .26, 1.00, .5), (.04, -.22, .16, .38, .0), (-.28, -.26, .11, .22, -.6), (.48, -.20, .11, .26, .9)),
                            ((.02, .04, .25, .78, .3), (-.30, -.08, .17, .50, -.7), (.32, -.16, .15, .36, .8)))):
        r = np.random.default_rng(60 + no); P = [dis_kaya(x, y, g, h, r.uniform(.14, .30), math.radians(90) - e * 1.1, r, r.uniform(.8, 1.25)) for x, y, g, h, e in D]
        for i in range(12):                                 # dibinde kopmuş taşlar
            a, q = r.random() * TAU, r.uniform(.34, .62); bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=1, radius=r.uniform(.028, .070), location=(q * math.cos(a), q * .72 * math.sin(a) - .06, .015)); o = bpy.context.object; o.scale = (1.2, 1, .8); o.rotation_euler.z = a * 5; o.data.materials.append(TAS)
            for v in o.data.vertices: v.co *= r.uniform(.75, 1.2)
            P.append(o)
        KUME.append(P)
    def goster(i):
        for j, P in enumerate(KUME):
            for o in P: o.hide_render = j != i
    K.pisir('dis', [o for P in KUME for o in P], 1.44, 1.42, dik=True, ppm=74, capa=(.72, 1.02), kare=4, hazirla=goster)
if istek('yatak'):
    YT = []
    for no in range(2):
        r = np.random.default_rng(71 + no); C = np.stack([r.uniform(-.75, .75, 46), r.uniform(-1.35, 1.35, 46)], 1); kalk = r.uniform(-.2, 1.0, 46); ex, ey = r.normal(0, .22, 46), r.normal(0, .22, 46); sac = r.random(46)
        def fn(x, y, C=C, kalk=kalk, ex=ex, ey=ey, sac=sac, k=30 * no):
            n, n2 = fbm(x + 7 + k, y + 9, 3, 0, 5, 301), fbm(x + 7 + k, y + 9, 12, 0, 3, 307); kesek = fbm(x + 3 + k, y + 5, 4, 0, 3, 311); d, i = parcali(x + (n - .5) * .20 + (n2 - .5) * .06, y + (n2 - .5) * .10 + (kesek - .5) * .16, C)
            q = np.abs(y) / 1.12; e = x + .10 * q ** 2 + (n - .5) * .20; en = np.clip(1 - q ** 2.4, 0, 1); ic = np.exp(-((e + .08) / .26) ** 2) * en                                # kor yatağın ortasında toplanır, dışa ve uçlara doğru söner
            z = (.05 + .13 * kalk[i]) * ss(.0, .10, d) + ex[i] * (x - C[i, 0]) * .6 + ey[i] * (y - C[i, 1]) * .6 - .16 * ic + .22 * np.exp(-((e - .34) / .12) ** 2) * np.clip(kesek - .30, 0, 1) * en * 2 + (n - .5) * .09 + (n2 - .5) * .05; z = z - .16 * (1 - ss(.01, .06, d))
            catlak = np.clip(1.10 - d / (.030 + .034 * sac[i]), 0, 1); koz = ss(.62, .80, sac[i] + (n2 - .5) * .5) * ss(.45, .72, n2 + .10); isi = np.clip(catlak * (.35 + .75 * n) + koz * .46, 0, 1) * np.clip(ic * 1.5, 0, 1) * .84
            R = toprak_rengi(n, z * .7 + .02, .95); R = karis(R, YANIK, np.clip(ic * 1.25 + .15, 0, .90) * (.70 + .5 * n)); R = karis(R, (.115, .100, .088), np.clip(ic * ss(.55, .75, kesek + n2 * .2), 0, .5) * (1 - koz)); R = karis(R, YANIK, (1 - ss(.01, .06, d)) * .7); R = kor_boya(R, isi)
            A = ss(.04, .30, en - .06 + (kesek - .5) * .70) * (1 - ss(.42, .62, np.abs(e) + (kesek - .5) * .50)); return z, R, np.where(isi > .03, .5 + .5 * isi, 0), A
        YT.append(arazi(-.80, .80, -1.35, 1.35, .0095, fn))
    K.pisir('yatak', YT, 1.40, 2.50, ppm=74, capa=(.70, 1.25), kare=2, hazirla=lambda i: [setattr(o, 'hide_render', j != i) for j, o in enumerate(YT)])

# ================================================================ naranın sınırı: komutandan dışa savrulan toprak dilimi (+x dışarı); içi sıcak
if istek('dilim'):
    def fn(x, y):
        n, n2 = fbm(x + 7, y + 7, 3, 0, 5, 211), fbm(x + 7, y + 7, 11, 0, 3, 223); kesek = fbm(x + 3, y + 5, 5, 0, 3, 227); q = np.abs(y) / 1.22; e = x + .42 * q ** 2 + (n - .5) * .16; en = np.clip(1 - q ** 2.6, 0, 1)
        cukur = np.exp(-((e + .30) / .17) ** 2); sirt = np.where(e < .02, np.exp(-((e - .02) / .115) ** 2), np.exp(-((e - .02) / .27) ** 2)); sac = np.exp(-((e - .44) / .16) ** 2)
        z = (-.26 * cukur + sirt * (.16 + .40 * np.clip(kesek - .22, 0, 1)) + sac * .55 * np.clip(kesek - .46, 0, 1)) * en + (n - .5) * .10 + (n2 - .5) * .05; isi = np.clip(1.25 - np.abs(e + .30 + (n2 - .5) * .10) / .085, 0, 1) * en * (.60 + .6 * n2) * .80
        R = toprak_rengi(n, z * .8 + .02, 1.05); R = karis(R, tuple(c * 1.35 for c in ACIK), np.clip(sirt * en * ss(.40, .70, kesek + n2 * .2 - .1), 0, .85)); R = karis(R, YANIK, np.clip(cukur * en * 1.1, 0, .9)); ot = sac * ss(.50, .62, kesek + (n2 - .5) * .5) * en; R = karis(R, (.080, .098, .020), ot * .85); R = karis(R, (.42, .13, .022), ss(.04, .30, isi)); R = karis(R, (.96, .46, .095), ss(.26, .66, isi)); R = karis(R, (1, .74, .34), ss(.68, .95, isi))      # tunç rengi sıcaklık: dostun işidir, vurulacak yerin kızılı değil
        A = ss(.02, .26, en - .12 + (kesek - .5) * .55) * (1 - ss(.50, .66, e + (kesek - .5) * .62)) * ss(-.62, -.46, e + (n2 - .5) * .16); return z, R, np.where(isi > .03, .5 + .5 * isi, 0), A
    K.pisir('dilim', [arazi(-1.05, .95, -1.40, 1.40, .0105, fn)], 1.80, 2.60, ppm=78, capa=(1.0, 1.30))

# ================================================================ patlama alanı: içe göçen kızgın yarıklı toprak, kenarda kalkmış levhalar (tam 2,6 m)
if istek('yarik'):
    R0 = 2.6; r = np.random.default_rng(34); C = [(0, 0)]
    for rr, n in ((.55, 6), (1.15, 11), (1.75, 16), (2.35, 24), (3.0, 30)):
        f = r.random() * TAU; C += [((rr + r.normal(0, .11)) * math.cos(f + (i + r.uniform(-.36, .36)) / n * TAU), (rr + r.normal(0, .11)) * math.sin(f + (i + r.uniform(-.36, .36)) / n * TAU)) for i in range(n)]
    C = np.array(C); kalk = r.uniform(.25, 1.25, len(C)); ex, ey = r.normal(0, .13, len(C)), r.normal(0, .13, len(C)); CR = np.hypot(C[:, 0], C[:, 1])
    kut = lambda q, f: (q * math.cos(f), q * math.sin(f)); n, Q, FI = 11, [], []
    for i in range(n):
        f = (i + r.uniform(-.27, .27)) / n * TAU; FI.append(f); son = 2.40 + r.uniform(-.22, .10); G = gezgin(kut(.05, f), kut(son, f + r.normal(0, .05)), 12, .085, r); Q.append((G, .125, .022))
        for j, s in ((3, 1), (5, -1), (7, 1), (8, -1)):
            if r.random() < .78: q = np.hypot(*G[j]); Q.append((gezgin(G[j], kut(min(2.45, q + r.uniform(.40, .85)), math.atan2(G[j][1], G[j][0]) + s * r.uniform(.26, .48)), 6, .05, r), .048, .006))
    for i in range(n):                                     # halka çatlakları: ışınları yer yer birbirine bağlar
        for q, w in ((.95, .034), (1.62, .030), (2.28, .036)):
            if r.random() < .62: a, b = FI[i], FI[(i + 1) % n] + (TAU if i == n - 1 else 0); u = np.linspace(a, b, 8); Q.append((np.array([kut(q + r.normal(0, .05), t) for t in u]), w, w * .6))
    def fn(x, y):
        n, n2 = fbm(x + 9, y + 9, 2.5, 0, 5, 113), fbm(x + 9, y + 9, 11, 0, 3, 127); X, Y = x + (n - .5) * .22 + (n2 - .5) * .05, y + (fbm(x + 40, y + 9, 2.5, 0, 4, 131) - .5) * .22; d, i = parcali(X, Y, C); q = np.hypot(x, y); bo = np.maximum(q, .01); k = cizgi(x + (n - .5) * .12, y + (n2 - .5) * .07, Q); kesek = fbm(x + 3, y + 7, 4, 0, 3, 137)
        ken = ss(1.75, 2.42, q) * (1 - ss(2.52, 2.78, q)); dis = ((x - C[i, 0]) * x + (y - C[i, 1]) * y) / bo
        z = ex[i] * (x - C[i, 0]) + ey[i] * (y - C[i, 1]) + ken * kalk[i] * (.17 + .34 * dis) - .30 * np.exp(-(q / .75) ** 2) + (n - .5) * .13 + (n2 - .5) * .055 + .16 * np.exp(-((q - 2.62) / .10) ** 2) * np.clip(kesek - .3, 0, 1) * 2
        z = z - .10 * (1 - ss(.012, .050, d)) * ss(.5, 1.0, q); yar = 1 - ss(.35, 1.25, k); z = z - .30 * yar; isi = np.clip(1.20 - k * .60, 0, 1) * (.70 + .60 * n2) * (1 - .62 * ss(1.2, 2.5, q)); isi = np.maximum(isi, np.exp(-(q / .34) ** 2) * (.55 + .5 * n2)); isi = isi * (1 - ss(2.45, 2.7, q))
        R = toprak_rengi(n, z * .8 + .02, 1.0); R = karis(R, YANIK, np.clip(1.12 - q * .42, 0, .92) * (.65 + .6 * n)); R = karis(R, YANIK, np.clip(1 - k * .22, 0, .85)); R = karis(R, YANIK, (1 - ss(.01, .05, d)) * .6); R = kor_boya(R, isi)
        A = 1 - ss(R0 - .04, R0 + .16, q + (kesek - .5) * .85); return z, R, np.where(isi > .03, .5 + .5 * isi, 0), A
    K.pisir('yarik', [arazi(-3.0, 3.0, -3.0, 3.0, .0125, fn)], 5.8, 5.8, ppm=70)

# ================================================================ vurulacak düşman: dağlama mühür (kızgın halka ve çapraz kılıç) ve içe kapanan pençe
def kilic(m, kabza):
    """Ucu +x'te kılıç"""
    P = [namlu(np.array([-.36, -.30, .40, .60, .72]), np.array([.092, .098, .080, .056, .003]), np.array([.10, .105, .095, .07, .02]), m, m)]
    P.append(levha([(-.40, -.21), (-.33, -.23), (-.31, 0), (-.33, .23), (-.40, .21), (-.385, 0)], .035, .025, kabza, .09)); P.append(cubuk([(-.40, 0, .08), (-.60, 0, .08)], .042, kabza)); P.append(kure(-.65, 0, .08, .072, kabza)); return P


def cevre(r0, r1, n=96, oynama=.010, tohum=1):
    q = np.random.default_rng(tohum); a = [(r1 + q.normal(0, oynama)) for _ in range(n)]; b = [(r0 + q.normal(0, oynama)) for _ in range(n)]
    return [(a[i] * math.cos(i / n * TAU), a[i] * math.sin(i / n * TAU)) for i in range(n)], [(b[i] * math.cos(-i / n * TAU), b[i] * math.sin(-i / n * TAU)) for i in range(n)]


if istek('muhur'):
    def fn(x, y):
        n, n2 = fbm(x + 5, y + 5, 4, 0, 5, 149), fbm(x + 5, y + 5, 12, 0, 3, 151); q = np.hypot(x, y) + (n - .5) * .16; z = -.05 * (1 - ss(.80, .98, q)) + .07 * np.exp(-((q - 1.03) / .07) ** 2) * n + (n2 - .5) * .03
        R = karis(toprak_rengi(n, z, .7), YANIK, 1 - ss(.75, 1.05, q) * .8); return z, R, np.zeros_like(x), 1 - ss(.99, 1.18, q + (n2 - .5) * .22)
    kz = kizgin('muhur', guc=1.30); d, i = cevre(.745, .945); P = [arazi(-1.25, 1.25, -1.25, 1.25, .012, fn), levha(d, .035, .040, KOYU, .05, delik=[i])]
    P.append(cubuk([(.845 * math.cos(a), .845 * math.sin(a), .115) for a in np.linspace(0, TAU, 90, endpoint=False)], .048, kz, True))
    for k in range(8): P.append(donmus(levha([(.75, -.055), (.95, -.055), (.95, .055), (.75, .055)], .055, .02, KOYU, .10), (k + .5) * TAU / 8 + .39))
    for a in (45, 135): P += [donmus(o, math.radians(a), z=.08 if a == 45 else .17, b=1.24) for o in kilic(kz, kz)]
    K.pisir('muhur', P, 2.36, 2.36, ppm=92)
if istek('pence'):
    kz = kizgin('pence', -.55, .05, 1.7); P = [namlu(np.array([-.34, -.20, -.02, .20, .40, .52]), np.array([.14, .215, .20, .125, .045, .003]), np.array([.10, .15, .16, .12, .07, .015]), kz, kz)]
    P += [levha([(-.44, -.30), (-.30, -.34), (-.20, -.16), (-.16, 0), (-.20, .16), (-.30, .34), (-.44, .30), (-.36, 0)], .045, .030, KOYU, .06), kure(-.27, 0, .16, .062, TUNC, .7)]
    K.pisir('pence', P, 1.10, .80, ppm=100, capa=(.50, .40))

# ================================================================ menzil: tunç başlıklı kazık (krallık bezi bağlı) ve yere çakılı çentik
if istek('kazik'):
    r = np.random.default_rng(3); P = [silindir(0, 0, -.05, 1.06, .072, .056, AHSAP, 9), silindir(0, 0, 1.00, 1.11, .092, .092, TUNC, 12), silindir(0, 0, 1.11, 1.44, .115, .004, ALTIN, 4), silindir(0, 0, 1.04, 1.075, .108, .108, ALTIN, 14), kure(0, 0, 1.12, .078, ALTIN, .6)]
    P += [cubuk([(.076 * math.cos(a), .076 * math.sin(a), .60 + .011 * a) for a in np.linspace(0, TAU * 3, 60)], .026, DERI), silindir(0, 0, .20, .26, .088, .086, KOYU, 12)]
    for k, (bx, bz) in enumerate(((.30, -.34), (.17, -.46))):
        V, F, nu, nv = [], [], 5, 12
        for j in range(nv):
            t = j / (nv - 1); X, Zz = .05 + bx * t ** .8, .72 + bz * t ** 1.15 - .02 * k; g = .075 + .025 * t
            for i in range(nu): u = i / (nu - 1) * 2 - 1; V.append((X + u * g * .55, -.07 - .05 * math.sin(t * 5 + k * 2) - .03 * u, Zz + u * g))
        F = [(j * nu + i, j * nu + i + 1, (j + 1) * nu + i + 1, (j + 1) * nu + i) for j in range(nv - 1) for i in range(nu - 1)]; o = ag(V, F, KUMAS); o.modifiers.new('k', 'SOLIDIFY').thickness = .014; P.append(o)
    for i in range(9): a = i / 9 * TAU; P.append(o := kure(.12 * math.cos(a), .12 * math.sin(a), .01, .045 + .03 * r.random(), None or AHSAP, .8, 8))
    K.pisir('kazik', P, .84, 1.44, dik=True, ppm=92, capa=(.28, 1.30))
if istek('centik'):
    P = [levha([(-.42, 0), (-.30, .135), (.30, .135), (.42, 0), (.30, -.135), (-.30, -.135)], .012, .030, KOYU, .01), levha([(-.35, 0), (-.22, .085), (.22, .085), (.35, 0), (.22, -.085), (-.22, -.085)], .035, .045, ALTIN, .05), kure(0, 0, .15, .070, KOYU, .7)]
    K.pisir('centik', P, .96, .40, ppm=92)

# ================================================================ varış damgası: at başlı tunç madalyon
if istek('damga'):
    sys.path.insert(0, os.path.join(K.KOK, 'art', 'gorsel')); import at as AT
    b, cy, cz = 1.86, .930, 1.700; esle = lambda V: np.stack([(V[:, 1] - cy) * b, (V[:, 2] - cz) * b, V[:, 0] * b * .85 + .10], 1)
    V, F = AT.at_ag(.0070); V = np.asarray(V); k = (V[:, 1] > .05) & (V[:, 2] > .85) & (np.hypot((V[:, 1] - cy) * b, (V[:, 2] - cz) * b) < 1.13); yeni = -np.ones(len(V), int); yeni[k] = np.arange(k.sum()); F = F[k[F].all(1)]; bas = ag(esle(V[k]), yeni[F], TUNC); P = [bas]
    for v, f, *_ in AT.yele(yan_=1):
        v = np.asarray(v); e = esle(v)
        if np.hypot(e[:, 0], e[:, 1]).max() < 1.16: P.append(ag(e, f, ALTIN))
    agac = BVHTree.FromObject(bas, bpy.context.evaluated_depsgraph_get())
    def kayis(N, r, m): return cubuk([(x, y, ((agac.ray_cast(Vector((x, y, 3)), Vector((0, 0, -1)))[0] or Vector((0, 0, .1))).z + .006)) for (y_, z_) in N for x, y in [((y_ - cy) * b, (z_ - cz) * b)]], r, m)
    ara = lambda p, q, n=8: [(p[0] + (q[0] - p[0]) * i / n, p[1] + (q[1] - p[1]) * i / n) for i in range(n + 1)]
    P += [kayis(ara((1.262, 1.700), (1.170, 1.560)), .024, CELIK), kayis(ara((1.255, 1.690), (1.085, 1.905)), .022, CELIK), kayis(ara((1.085, 1.905), (1.010, 1.655)), .022, CELIK), kayis(ara((1.180, 1.900), (1.060, 1.940), 5), .022, CELIK)]
    d, i = cevre(1.10, 1.30, 120, .003); P += [levha(cokgen(80, 1.24), .03, .03, MINE, -.02), levha(d, .09, .045, TUNC, .10, delik=[i]), levha(cokgen(90, 1.335), .02, .02, KOYU, -.01)]
    P += [cubuk([(1.20 * math.cos(a) + .030 * math.cos(a * 34 + f) * math.cos(a), 1.20 * math.sin(a) + .030 * math.cos(a * 34 + f) * math.sin(a), .225 + .030 * math.sin(a * 34 + f)) for a in np.linspace(0, TAU, 700, endpoint=False)], .030, ALTIN, True, 3) for f in (0, math.pi)]
    P += [cubuk([(1.075 * math.cos(a), 1.075 * math.sin(a), .17) for a in np.linspace(0, TAU, 90, endpoint=False)], .022, ALTIN, True)]
    K.pisir('damga', P, 2.76, 2.76, ppm=88)

# ================================================================ varış alemi: tuğ. Üstte tunç at başı, altında rüzgârda sallanan krallık renkli at kuyrukları
if istek('alem'):
    sys.path.insert(0, os.path.join(K.KOK, 'art', 'gorsel')); import at as AT
    b, cy, cz, H = 1.50, .84, 1.44, 2.46; ac = math.radians(-24); ca, sa = math.cos(ac), math.sin(ac)
    def esle(V): X, Yy, Z = (V[:, 1] - cy) * b, -V[:, 0] * b * 1.15, (V[:, 2] - cz) * b; return np.stack([X * ca - Yy * sa, X * sa + Yy * ca, Z + H], 1)
    V, F = AT.at_ag(.0090); V = np.asarray(V); k = (V[:, 1] > .40) & (V[:, 2] + (V[:, 1] - .88) * .80 > 1.42) & (V[:, 2] > 1.36); yeni = -np.ones(len(V), int); yeni[k] = np.arange(k.sum()); F = F[k[F].all(1)]; P = [ag(esle(V[k]), yeni[F], TUNC)]
    for v, f, *_ in AT.yele(yan_=1):
        v = np.asarray(v)
        if v[:, 1].min() > .52: P.append(ag(esle(v), f, ALTIN))
    P += [silindir(0, 0, 0, H + .06, .050, .044, AHSAP, 12), silindir(-.02, 0, H - .06, H + .05, .17, .23, TUNC, 24), cubuk([(.235 * math.cos(a) - .02, .235 * math.sin(a), H + .05) for a in np.linspace(0, TAU, 40, endpoint=False)], .034, ALTIN, True), silindir(-.02, 0, H - .14, H - .05, .10, .17, ALTIN, 24), kure(0, 0, H - .22, .105, ALTIN), silindir(0, 0, .52, .62, .072, .072, TUNC, 12), silindir(0, 0, H - .62, H - .52, .078, .078, TUNC, 14), silindir(0, 0, 0, .10, .20, .10, KOYU, 14)]
    kol = [(-.40, -.03, H - .40), (-.20, -.03, H - .30), (0, -.03, H - .27), (.20, -.03, H - .30), (.40, -.03, H - .40)]; P.append(cubuk(kol, .040, TUNC)); TUY = K.malz('tuy', (.62, .62, .62), leke=.45, olcek=9, pas=.016, pas_olcek=30, renk2=(.36, .36, .36)); KUY = []
    for x, z, boy_ in ((-.40, H - .42, 1.05), (.40, H - .42, 1.05), (0, H - .60, 1.30)):
        P += [kure(x, -.05, z, .075, ALTIN), silindir(x, -.05, z - .16, z - .04, .085, .055, TUNC, 14)]
        for i in range(9):
            a = i / 9 * TAU; r = np.random.default_rng(i + int(x * 10) + 40); v, f, _ = AT.tutam([(0, 0, 0), (.055 * math.cos(a), .045 * math.sin(a), -.25 * boy_), (.085 * math.cos(a), .06 * math.sin(a), -.60 * boy_), (.05 * math.cos(a), .04 * math.sin(a), -(.86 + .14 * r.random()) * boy_)], .050, .020, (math.sin(a) * .4, -1, .1), .02, i + 7, 6, 20); o = ag(v, f, TUY if i % 4 else MINE2); o.location = (x, -.05, z - .14); KUY.append((o, np.asarray(v, float), x, boy_)); P.append(o)
    def sal(i):
        f = i / 6 * TAU
        for o, v, x, bo in KUY: t = np.clip(-v[:, 2] / bo, 0, 1); yaz(o, np.stack([v[:, 0] + t ** 1.4 * (.20 + .11 * np.sin(f - t * 3.2 + x * 3)), v[:, 1] - .05 * t * np.sin(f - t * 3 + x), v[:, 2] + .08 * t ** 2 * (1 + np.sin(f - t * 3.2 + x * 3))], -1))
    def yaz(o, Q): o.data.vertices.foreach_set('co', np.asarray(Q, 'f4').ravel()); o.data.update()
    K.pisir('alem', P, 1.62, 3.00, dik=True, ppm=62, capa=(.72, 2.78), kare=6, hazirla=sal)

# ================================================================ yapı hedefi: çatının üstünde asılı, ucu aşağı bakan kızgın damga
if istek('asili'):
    kz = kizgin('asili', guc=1.45); D = [(-.62, .56), (-.30, .66), (0, .60), (.30, .66), (.62, .56), (.64, .10), (.52, -.26), (.28, -.58), (0, -.98), (-.28, -.58), (-.52, -.26), (-.64, .10)]; ic = lambda t, d=0.0: [(x * t, y * t + d) for x, y in D]
    P = [levha(ic(1.06), .05, .05, KOYU, .0), levha(ic(1.0), .04, .035, TUNC, .07, delik=[ic(.88)[::-1]]), levha(ic(.86), .02, .02, K.malz('demir2', (.030, .024, .022), metal=.5, leke=.4, pas=.02), .05), cubuk([(x, y, .135) for x, y in ic(.80, -.01)], .040, kz, True)]
    P += [kure(x * .94, y * .94, .15, .046, ALTIN, .7) for x, y in D]
    for a in (45, 135): P += [donmus(o, math.radians(a) + math.pi, y=.06, z=.11 if a == 45 else .22, b=.74) for o in kilic(kz, kz)]
    for o in P:                                             # levha XY'de kuruldu: kameraya döner
        o.rotation_mode = 'XYZ'; o.matrix_world = Matrix.Rotation(math.radians(45), 4, 'X') @ Matrix.LocRotScale(o.location, o.rotation_euler, o.scale)
    K.pisir('asili', P, 1.50, 1.92, dik=True, ppm=76, capa=(.75, .80))

# ================================================================ etki alanının sınırı: duvar = yere saplanmış kalkanlar (kare: yüzün yönü), şifa = kandil
if istek('kalkan'):
    W, ZU, ZA, ZO = 1.06, 1.42, -.12, .58
    def yari(z): return W / 2 * np.where(z >= ZO, 1.0, np.maximum(0, 1 - np.clip((ZO - z) / (ZO - ZA), 0, 1) ** 1.95))
    def yuz(x, z, kalk=0.0): return -.17 * (1 - np.minimum(1, (2 * x / W) ** 2)) - kalk
    def tarla(kalk, sec, mats, nx=64, nz=84):
        u, v = np.meshgrid(np.linspace(-1, 1, nx + 1), np.linspace(0, 1, nz + 1)); z = ZA + v * (ZU - ZA); x = u * yari(z); z = z + .05 * np.abs(u) ** 2.2 * v ** 3; o = ag(np.stack([x, yuz(x, z, kalk + .010 * (fbm(x + 5, z + 5, 5, 0, 3, 241) - .5)), z], -1).reshape(-1, 3), [(j * (nx + 1) + i, j * (nx + 1) + i + 1, (j + 1) * (nx + 1) + i + 1, (j + 1) * (nx + 1) + i) for j in range(nz) for i in range(nx)], mats[0])
        for m in mats[1:]: o.data.materials.append(m)
        if len(mats) > 1:
            for p in o.data.polygons: c = p.center; p.material_index = sec(c.x, c.z)
        return o
    CEL2 = K.malz('cel2', (.30, .41, .60), metal=1, leke=.35, pas=.010, renk2=(.14, .20, .30)); BA, BB = K.malz('ba', (.74, .74, .74), leke=.40, olcek=6, pas=.012, renk2=(.50, .50, .50)), K.malz('bb', (.36, .36, .36), leke=.40, olcek=6, pas=.012, renk2=(.22, .22, .22)); TAHTA = K.malz('tahta', (.27, .155, .072), leke=.55, olcek=5, pas=.014, pas_olcek=18, renk2=(.11, .060, .028)); ZC = .88
    P = [tarla(.012, lambda x, z: 0 if (x < 0) == (z > ZC) else 1, [BA, BB]), tarla(-.045, None, [TAHTA])]
    n = 24; cv = [(-1, 1 - i / n) for i in range(n)] + [(1, i / n) for i in range(n)] + [(1 - 2 * i / n, 1) for i in range(n)]; Q = []
    for u, v in cv: z = ZA + v * (ZU - ZA); x = u * float(yari(z)); Q.append((x, float(yuz(x, z)) + .01, z + .05 * abs(u) ** 2.2 * v ** 3))
    P.append(cubuk(Q, .058, TUNC, True)); w = W / 2 - .06
    P += [cubuk([(0, float(yuz(0, z)) - .015, z) for z in np.linspace(.20, 1.36, 12)], .060, TUNC), cubuk([(x, float(yuz(x, ZC)) - .015, ZC) for x in np.linspace(-w, w, 16)], .060, TUNC), kure(0, -.19, ZC, .175, CEL2), kure(0, -.35, ZC, .045, ALTIN)]
    P += [kure(x, float(yuz(x, z)) - .07, z, .034, ALTIN) for x, z in ((0, 1.24), (0, .44), (-w + .06, ZC), (w - .06, ZC), (-.36, 1.24), (.36, 1.24), (-.34, .52), (.34, .52))]
    P += [cubuk([(x, float(yuz(x, z)) + .075, z) for x in np.linspace(-w, w, 12)], .034, CEL2) for z in (.66, 1.18)] + [cubuk([(x, .12 + .10 * math.sin(i / 8 * math.pi) - .12, .62 + .5 * i / 8) for i in range(9)], .036, DERI) for x in (-.15, .15)]
    mil = bpy.data.objects.new('mil', None); sc.collection.objects.link(mil)
    for o in P: o.parent = mil
    r = np.random.default_rng(9); T = []                     # dibinde kabarmış toprak
    for i in range(22):
        a, q = r.random() * TAU, r.uniform(.03, .27); bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=2, radius=r.uniform(.045, .10), location=(q * 1.2 * math.cos(a), q * .8 * math.sin(a) - .04, .0)); o = bpy.context.object; o.scale = (1.2, 1, .7); o.data.materials.append(K.malz('tp', (.120, .066, .030), leke=.6, olcek=7, pas=.05, pas_olcek=9, renk2=(.07, .042, .021)) if i == 0 else T[0].data.materials[0]); T.append(o)
        for v in o.data.vertices: v.co *= r.uniform(.80, 1.14)
    AC = [0, 24, 46, 66, 114, 136, 158, 180]; K.pisir('kalkan', P + T, 1.24, 1.76, dik=True, ppm=64, capa=(.62, 1.50), kare=8, hazirla=lambda i: setattr(mil, 'rotation_euler', (math.radians(6), 0, math.radians(AC[i]))))
if istek('kandil'):
    kz = K.malz('alev', (1, .70, .26), isi=1, leke=.5, olcek=4, renk2=(1, .36, .06)); P = [silindir(0, 0, .10, .74, .042, .034, TUNC, 12), kure(0, 0, .42, .080, ALTIN, .8), kure(0, 0, .15, .085, TUNC, .7), silindir(0, 0, .72, .90, .06, .215, TUNC, 20), silindir(0, 0, .88, .93, .235, .235, ALTIN, 24), silindir(0, 0, .925, .935, .19, .19, KOYU, 20)]
    P += [cubuk([(0, 0, .20), (.20 * math.cos(a), .20 * math.sin(a), .13), (.30 * math.cos(a), .30 * math.sin(a), .0)], .034, TUNC, yaricap=[1, 1, .8]) for a in (.5, .5 + TAU / 3, .5 + 2 * TAU / 3)] + [kure(.30 * math.cos(a), .30 * math.sin(a), .02, .052, ALTIN, .7) for a in (.5, .5 + TAU / 3, .5 + 2 * TAU / 3)]
    P += [cubuk([(.22 * math.cos(a), .22 * math.sin(a), .90), (.25 * math.cos(a), .25 * math.sin(a), 1.00)], .022, ALTIN) for a in np.arange(8) / 8 * TAU]; al = [silindir(dx, dy, .93, .93 + h, rr, .002, kz, 14) for dx, dy, h, rr in ((0, 0, .46, .115), (-.07, -.03, .30, .085), (.075, -.02, .34, .080))]
    def yan(i):
        f = i / 4 * TAU
        for j, o in enumerate(al): o.rotation_euler = (.10 * math.sin(f + j * 2), .16 * math.cos(f + j * 1.7), 0); o.scale = (1, 1, 1 + .16 * math.sin(f * 1 + j * 2.4))
    K.pisir('kandil', P + al, .76, 1.30, dik=True, ppm=84, capa=(.38, 1.14), kare=4, hazirla=yan)

# ================================================================ kumaş: askerin arkasında kalkan flama, hedefe saplanan sancak
def kumas_ag(nu, nv, desen):
    """nu × nv dörtgen; desen(u, v) → altın mı. İki malzeme: gri kumaş (takım rengi alır), altın nakış"""
    V = [(0, 0, 0)] * ((nu + 1) * (nv + 1)); F, M = [], []
    for j in range(nv):
        for i in range(nu): F.append((j * (nu + 1) + i, j * (nu + 1) + i + 1, (j + 1) * (nu + 1) + i + 1, (j + 1) * (nu + 1) + i)); M.append(1 if desen((i + .5) / nu, (j + .5) / nv) else 0)
    o = ag(V, F, KUMAS); o.data.materials.append(ALTIN)
    for p, m in zip(o.data.polygons, M): p.material_index = m
    o.modifiers.new('k', 'SOLIDIFY').thickness = .018; return o


def yaz(o, Q): o.data.vertices.foreach_set('co', np.asarray(Q, 'f4').ravel()); o.data.update()


KARE = 8
if istek('flama'):
    nu, nv = 120, 60; kes = lambda u, v: u < 1 - .34 * (1 - abs(2 * v - 1)); fl = kumas_ag(nu, nv, lambda u, v: v < .11 or v > .89 or u < .05 or abs(u - (1 - .34 * (1 - abs(2 * v - 1)))) < .05 or (abs(v - .5) < .07 and .18 < u < .46) or (abs(u - .32) < .035 and .24 < v < .76))
    P = [silindir(0, 0, 0, 1.86, .032, .028, AHSAP, 10), silindir(0, 0, 1.86, 2.10, .055, .003, ALTIN, 4), silindir(0, 0, 1.80, 1.87, .050, .050, ALTIN, 12), silindir(0, 0, 1.28, 1.32, .045, .045, TUNC, 12), fl]; U, Vv = np.meshgrid(np.linspace(0, 1, nu + 1), np.linspace(0, 1, nv + 1))
    def dal(i):
        f = i / KARE * TAU; u = U * (1 - .34 * (1 - np.abs(2 * Vv - 1))); yaz(fl, np.stack([.035 + u * .86 - .035 * u * np.cos(u * 6 - f) ** 2, np.sin(u * 7.2 - f + Vv * .7) * .19 * u ** .8, 1.30 + (1 - Vv) * .50 * (1 - .10 * u) - .10 * u ** 1.6 + .035 * u * np.sin(u * 5 - f)], -1))
    K.pisir('flama', P, 1.02, 1.62, dik=True, ppm=68, capa=(.08, 1.54), kare=KARE, hazirla=dal)
if istek('tumsek'):                                         # sancağın dibi: kabarmış toprak, taş
    r = np.random.default_rng(6)
    def fn(x, y):
        n, n2 = fbm(x + 5, y + 5, 4, 0, 5, 163), fbm(x + 5, y + 5, 12, 0, 3, 167); q = np.hypot(x, y) + (n - .5) * .34; z = .26 * np.exp(-(q / .34) ** 2) * (.5 + n) + (n - .5) * .20 + (n2 - .5) * .07 - .10 * np.exp(-((q - .66) / .12) ** 2)
        return z, toprak_rengi(n, z * .6 + .02, 1.05), np.zeros_like(x), 1 - ss(.62, .86, q + (n2 - .5) * .34)
    P = [arazi(-1.0, 1.0, -1.0, 1.0, .011, fn)]
    for i in range(16):
        a, q = r.random() * TAU, r.uniform(.22, .72); b = r.uniform(.045, .115); bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=2, radius=b, location=(q * math.cos(a), q * math.sin(a), .05)); o = bpy.context.object; o.scale = (1, r.uniform(.6, 1), .7); o.rotation_euler.z = a * 3; o.data.materials.append(AHSAP if i % 3 else TAS)
        for v in o.data.vertices: v.co *= r.uniform(.82, 1.12)
        P.append(o)
    K.pisir('tumsek', P, 1.96, 1.96, ppm=80)
if istek('sancak'):
    nu, nv = 92, 170
    def kule(u, v):
        x, y = abs(u - .5) * 2, (v - .20) / .40                # burçlu kule arması
        if not 0 <= y <= 1: return False
        if y < .16: return x < .46 and (x < .12 or .26 < x)
        if y < .34: return x < .46
        return x < .32 + .10 * max(0, y - .8) * 5 and not (y > .72 and x < .10)
    alt = lambda u: 1 - .17 * (1 - abs(2 * u - 1)); bz = kumas_ag(nu, nv, lambda u, v: min(u, 1 - u) < .075 or v < .045 or v > .935 or kule(u, v))
    P = [silindir(0, 0, 0, 2.72, .046, .040, AHSAP, 12), silindir(0, 0, 2.70, 3.10, .095, .003, ALTIN, 4), silindir(0, 0, 2.62, 2.72, .070, .070, ALTIN, 14), cubuk([(-.50, -.06, 2.50), (.50, -.06, 2.50)], .036, AHSAP), kure(-.53, -.06, 2.50, .062, ALTIN), kure(.53, -.06, 2.50, .062, ALTIN), silindir(0, 0, .46, .56, .062, .062, TUNC, 12), bz]
    P += [cubuk([(s * .50, -.06, 2.50), (s * .20, -.03, 2.66), (0, 0, 2.70)], .014, ALTIN) for s in (1, -1)]; U, Vv = np.meshgrid(np.linspace(0, 1, nu + 1), np.linspace(0, 1, nv + 1))
    def dal(i):
        f = i / KARE * TAU; v = Vv * (1 - .17 * (1 - np.abs(2 * U - 1))); s = np.sin(v * 6.0 - f + (U - .5) * 2.6); yaz(bz, np.stack([(U - .5) * (.88 - .07 * v) + .065 * v * np.sin(v * 4.4 - f), -.12 - .17 * v ** .8 * s - .05 * v + (.030 + .05 * v) * np.cos(U * 19 + .8 * np.sin(v * 3 - f)), 2.47 - v * 1.72 + .05 * v * s], -1))
    K.pisir('sancak', P, 1.22, 2.40, dik=True, ppm=69, capa=(.61, 2.28), kare=KARE, hazirla=dal)

# ================================================================ rozet: deri zeminli tunç künye, rakamlar ve simgeler (ekrana bakar)
if istek('rozet'):
    D = [(-.78, .32), (.62, .32), (.70, .22), (.92, 0), (.70, -.22), (.62, -.32), (-.78, -.32), (-.70, 0)]; I = [(-.70, .245), (.58, .245), (.64, .18), (.80, 0), (.64, -.18), (.58, -.245), (-.70, -.245), (-.62, 0)]
    P = [levha(D, .05, .035, TUNC, .05, delik=[I[::-1]]), levha([(x * 1.0, y * 1.0) for x, y in D], .01, .01, KOYU, .0), levha([(x * .97, y * .93) for x, y in I], .012, .015, KOYU, .02)]
    P += [kure(x, y, .13, .040, ALTIN, .6) for x, y in ((-.70, .28), (-.70, -.28), (.60, .28), (.60, -.28), (.845, 0))]; d, i = cevre(.30, .385, 60, 0); P += [donmus(levha(d, .05, .035, TUNC, .09, delik=[i]), x=-.42), donmus(levha(cokgen(48, .32), .02, .01, DERI, .06), x=-.42), donmus(cubuk([(.30 * math.cos(a), .30 * math.sin(a), .12) for a in np.linspace(0, TAU, 60, endpoint=False)], .016, ALTIN, True), x=-.42)]
    K.pisir('rozet', P, 1.90, .88, ppm=84, capa=(.95, .44))
for h in '0123456789':
    if istek('r' + h):
        c = bpy.data.curves.new('r', 'FONT'); c.body = h; c.font = bpy.data.fonts.load('C:/Windows/Fonts/palab.ttf', check_existing=True); c.size = .74; c.align_x, c.align_y = 'CENTER', 'CENTER'; c.extrude, c.bevel_depth, c.bevel_resolution = .03, .014, 2; o = _bagla('r', c, FILDISI); o.location.z = .1
        g = c.copy(); g.offset = .030; g.materials.clear(); a = _bagla('g', g, KOYU); a.location.z = .04
        K.pisir('r' + h, [a, o], .46, .60, ppm=84)
if istek('s_kilic'):
    P = [donmus(o, math.radians(a), z=.02 if a == 45 else .09, b=.46) for a in (45, 135) for o in kilic(KESKIN, ALTIN)]; K.pisir('s_kilic', P, .74, .74, ppm=84)
if istek('s_ordu'):                                          # miğfer
    P = [levha([(-.19, -.27), (-.225, -.05), (-.215, .10), (-.13, .22), (0, .265), (.13, .22), (.215, .10), (.225, -.05), (.19, -.27), (0, -.33)], .05, .045, KESKIN, .06), levha([(-.19, .035), (-.035, .015), (-.035, -.035), (-.19, -.015)], .02, .004, KOYU, .15), levha([(.19, -.015), (.035, -.035), (.035, .015), (.19, .035)], .02, .004, KOYU, .15)]
    P += [cubuk([(0, .25, .15), (0, .0, .175), (0, -.31, .15)], .030, ALTIN), cubuk([(-.215, .075, .13), (0, .055, .165), (.215, .075, .13)], .022, ALTIN)] + [kure(s * x, y, .155, .017, KOYU, .6) for s in (1, -1) for x, y in ((.07, -.12), (.13, -.12), (.07, -.19), (.13, -.19))]
    P += [levha([(-.02, .26), (-.12, .33), (-.02, .385), (.14, .37), (.24, .27), (.13, .29), (.03, .27)], .03, .02, KUMAS, .05)]; K.pisir('s_ordu', P, .74, .80, ppm=84)

# ================================================================ dosta ne olacağını söyleyen damga: nara (kılıç ve iki çatal), duvar (kalkan), şifa (haç), boru (boynuz)
def damga(ad, ic):
    d, i = cevre(.36, .46, 72, .002); P = [levha(cokgen(56, .43), .02, .02, KOYU, .0), levha(d, .035, .032, TUNC, .04, delik=[i])]
    P += [kure(.41 * math.cos(a), .41 * math.sin(a), .115, .028, ALTIN, .6) for a in np.arange(8) / 8 * TAU]; K.pisir(ad, P + ic, 1.04, 1.04, ppm=92)


if istek('d_duvar'): damga('d_duvar', [levha([(-.22, .22), (0, .26), (.22, .22), (.21, -.02), (.12, -.20), (0, -.29), (-.12, -.20), (-.21, -.02)], .04, .030, ALTIN, .06), levha([(-.17, .17), (0, .205), (.17, .17), (.16, -.02), (.09, -.16), (0, -.23), (-.09, -.16), (-.16, -.02)], .02, .012, KUMAS, .115), cubuk([(0, .18, .145), (0, -.20, .145)], .024, KESKIN), cubuk([(-.15, .05, .145), (.15, .05, .145)], .024, KESKIN), kure(0, .05, .15, .062, ALTIN, .7)])
if istek('d_nara'): damga('d_nara', [donmus(o, math.pi / 2, y=.02, z=.10, b=.44) for o in kilic(KESKIN, ALTIN)] + [levha([(s * .10, y), (s * .29, y - .13), (s * .29, y - .03), (s * .10, y + .10)][::s], .03, .018, ALTIN, .08) for s in (1, -1) for y in (.09, -.09)])
if istek('d_boru'):                                          # savaş borusu: tek parça tunç boynuz tablanın iki yanından taşar, biçimi kenarından okunur; gövdesi alttan dolanır (üst yarıyı asker örter)
    BORU = K.malz('boru', (.88, .44, .070), metal=.30, leke=.30, olcek=5, pas=.006, pas_olcek=12, renk2=(.58, .235, .028)); ZEMIN = K.malz('zemin', (.205, .100, .050), leke=.35, pas=.012, pas_olcek=30); KENAR = K.malz('kenar', (.150, .070, .018), metal=.8, leke=.5, olcek=7, pas=.016, pas_olcek=12)
    t = np.linspace(0, 1, 48); B_ = np.array([(-.60, .20), (-.56, -.34), (-.02, -.52), (.40, -.02)]); N = sum(k[:, None] * q for k, q in zip(((1 - t) ** 3, 3 * t * (1 - t) ** 2, 3 * t * t * (1 - t), t ** 3), B_)); R_ = .034 + .082 * t + .120 * ss(.66, 1.0, t) ** 1.4
    yon = N[-1] - N[-3]; yon = yon / np.hypot(*yon); u_ = Vector((-yon[1], yon[0], 0)); v_ = Vector((yon[0] * -.70, yon[1] * -.70, .71)); C = Vector((*(N[-1] + yon * .105), .27)); r_ = R_[-1] * 1.04      # ağzın çemberi: yukarı bakar, içi görünür
    agiz = [C + (u_ * math.cos(a) + v_ * math.sin(a)) * r_ for a in np.linspace(0, TAU, 48, endpoint=False)]
    P = [cubuk([(x, y, .10) for x, y in N], 1, KOYU, yaricap=R_ + .026, res=6), cubuk([(x, y, .20) for x, y in N], 1, BORU, yaricap=R_, res=8), ag([C - Vector((*yon, 0)) * .03] + agiz, [(0, i + 1, (i + 1) % 48 + 1) for i in range(48)], KOYU, False), cubuk(agiz, .034, ALTIN, True), cubuk([a + Vector((0, 0, -.06)) for a in agiz], .058, KOYU, True), kure(N[0][0], N[0][1], .22, .062, ALTIN)]
    d, i = cevre(.375, .41, 72, .002); P += [donmus(o, y=-.03) for o in (levha(cokgen(56, .39), .02, .02, ZEMIN, .0), levha(d, .03, .022, KENAR, .03, delik=[i]))]; K.pisir('d_boru', P, 1.40, 1.02, ppm=88, capa=(.69, .50))
if istek('d_sifa'): damga('d_sifa', [levha([(-.075, .27), (.075, .27), (.055, .055), (.27, .075), (.27, -.075), (.055, -.055), (.075, -.27), (-.075, -.27), (-.055, -.055), (-.27, -.075), (-.27, .075), (-.055, .055)], .045, .028, ALTIN, .07), kure(0, 0, .12, .075, KESKIN, .7)])
