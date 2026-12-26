# Birinci şahıs gövde/silah modeli → client/assets/fp/fp_rider.kfp + fp_rider_{base,nrm,orm}.webp
#   blender -b -P art/fp/export_viewmodel.py                  hepsi (~1 dk)
#   blender -b -P art/fp/export_viewmodel.py -- --anim        yalnız klipler (ağ ve dokular kalır, ~3 sn)
#   blender -b -P art/fp/export_viewmodel.py -- --mesh        ağ + klipler (dokular kalır)
#   ek: --size=1024 (taslak doku) · --out=<klasör>
#
# Baş Komutan'ın (art/commander/commander_model.py) malzemeleri ve ölçüleriyle, yakından bakmaya dayanıklı ayrı bir model:
# at boynu (yele, kulak, dizgin, kaparison, boyun zırhı), zırhlı kollar, mızrak, kalkan, eyer ve bacaklar.
#
# Uzay (Blender): başlangıç noktası BİNİCİNİN GÖZÜ, +X sağ, +Y ileri, +Z yukarı, gerçek metre. Yazarken SCALE ile
# oyuncak ölçeğe iner ve three eksenine (x, z, -y) çevrilir. Ağ, kemiklerin dönüşsüz dinlenme pozundadır; klip matrisi
# M = eklem(t) · eklem(dinlenme)^-1, yani köşe = M[kemik] · köşe (sözleşmedeki birlik biçimiyle aynı kural).
#
# Birlik biçimine ek diziler: `.uv` (u2×2, v yukarı), `.skin` (u1×4: ikinci kemik, ağırlığı, dalgalanma, kumaş parıltısı).
# meta.units.fp_rider.parents / pivots: çalışırken klipler ebeveyne göre dönüş + konum olarak karıştırılsın diye.
import os, sys, math, random, time, json, struct
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..', '..'))
ARGS = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
OUT = next((a.split('=')[1] for a in ARGS if a.startswith('--out=')), os.path.join(ROOT, 'client', 'assets', 'fp'))
SIZE = int(next((a.split('=')[1] for a in ARGS if a.startswith('--size=')), 2048))
SCALE = 0.72                      # komutanın oyundaki kök ölçeği (art/units/heroes.py)
NAME = 'fp_rider'
A = lambda *p: np.array(p, float)
PI = math.pi


def nrm(v):
    v = np.asarray(v, float)
    return v / max(1e-9, np.linalg.norm(v))


def tab(T, t):
    """Eşit aralıklı tabloda Catmull-Rom"""
    T = np.asarray(T, float)
    n = len(T) - 1
    x = min(max(t, 0.0), 1.0) * n
    i = min(int(x), n - 1)
    f = x - i
    a, b, c, d = T[max(i - 1, 0)], T[i], T[i + 1], T[min(i + 2, n)]
    return 0.5 * (2 * b + (c - a) * f + (2 * a - 5 * b + 4 * c - d) * f * f + (-a + 3 * b - 3 * c + d) * f ** 3)


def spow(v, p):
    return math.copysign(abs(v) ** p, v)


# ================================================================ iskelet
HX, HY, HZ_ = 0.27, -0.06, -0.33                      # omuz
G_OFF = {'R': A(-0.034, 0.088, 0.0), 'L': A(0.034, 0.088, 0.0)}   # bilek → tutuş merkezi (dinlenmede)
L1, L2 = 0.30, 0.27                                   # üst kol, ön kol
NECK = [(0, 0.26, -1.03), (0, 0.52, -0.86), (0, 0.77, -0.69), (0, 0.985, -0.565)]
NECK_R = [(0.205, 0.31), (0.160, 0.245), (0.118, 0.175), (0.092, 0.128)]
HEAD = [(0, 0.975, -0.575), (0, 1.13, -0.62), (0, 1.31, -0.82), (0, 1.41, -0.98)]
HEAD_R = [(0.092, 0.118), (0.108, 0.140), (0.082, 0.100), (0.066, 0.082)]
BONES, PARENT, PIVOT = [], [], {}


def bone(name, parent, piv):
    BONES.append(name)
    PARENT.append(BONES.index(parent) if parent else -1)
    PIVOT[name] = np.asarray(piv, float)


bone('root', None, (0, -0.10, -0.80))
NT = (0.10, 0.40, 0.70)                               # boyun kemiklerinin eğri üstündeki yeri
for i, t in enumerate(NT):
    bone(f'n{i + 1}', BONES[-1], tab(NECK, t))
bone('head', 'n3', HEAD[0])
bone('earL', 'head', (-0.050, 1.000, -0.452))
bone('earR', 'head', (0.050, 1.000, -0.452))
for s, sx in (('R', 1), ('L', -1)):
    bone('ua' + s, None, (sx * HX, HY, HZ_))
    bone('fa' + s, 'ua' + s, (sx * HX, HY + L1, HZ_))
    bone('ha' + s, 'fa' + s, (sx * HX, HY + L1 + L2, HZ_))
bone('lance', 'haR', PIVOT['haR'] + G_OFF['R'])
bone('shield', 'faL', PIVOT['haL'] + G_OFF['L'])
N_ANIM = len(BONES)                                   # bundan sonrakileri viewmodel.js her kare kendisi kurar
PEN_X = (0.0, 0.16, 0.32, 0.48)                       # flama zinciri (mızraktan uzaklık)
PEN_Z = 1.72
for i, x in enumerate(PEN_X):
    bone(f'pen{i}', 'lance', PIVOT['lance'] + A(0, -x - 0.017, PEN_Z))
N_REIN = 7
MANES = 10                                            # dokuları ayrı yele tutamı çeşidi
for s, sx in (('L', -1), ('R', 1)):
    for i in range(N_REIN):
        bone(f'rein{s}{i}', None, (sx * 3.0, 0.15 * i, 0))   # dinlenmede düz şerit, sahneden uzakta (AO'yu bozmasın)
# Yetenek eşyası: viewmodel.js klibin `horn` / `sancak` aralığında gösterir, öteki zaman sıfıra ölçekler
SANCAK_Z = 1.62                                       # sancağın sapa bağlandığı yer (tutuştan yukarı)
bone('horn', 'haL', PIVOT['haL'] + G_OFF['L'])
bone('sancak', 'lance', PIVOT['lance'] + A(0, 0, SANCAK_Z))


# ================================================================ ağ: parametrik yüzeyler
class Part:
    __slots__ = ('name', 'P', 'uv', 'F', 'mat', 'bone', 'solid', 'den', 'skin', 'flat', 'nu', 'nv', 'cu', 'cv', 'size', 'oco', 'sheen', 'share')


PARTS, Q = [], 1.0                                    # Q: ayrıntı oranı (uzak/eco ağ aynı yüzeylerin seyrek örneklemesi)
BONE = 'root'


def grid(name, fn, nu, nv, mat, cu=False, cv=False, solid=0.0, den=1.0, skin=None, flat=False, out=None, minu=3, minv=1,
         obj=None, caps=False, sheen=0, share=None):
    """fn(u, v) → 3B nokta. out: yüzün bakması gereken yön (kapalı yüzeylerde kendiliğinden dışa döner).
    share: dokusunu paylaştığı parçanın adı (yele tutamları). skin(P) → (kemik0, kemik1, ağırlık1, dalga). obj: malzeme deseninin nesne uzayı (4×4 ters)."""
    if Q < 1:
        nu, nv = max(minu, round(nu * Q)), max(minv, round(nv * Q))
    U, W = np.linspace(0, 1, nu + 1), np.linspace(0, 1, nv + 1)
    P = np.array([[fn(u, v) for u in U] for v in W], float)          # [v][u]
    if cu: P[:, -1] = P[:, 0]
    if cv: P[-1] = P[0]
    if caps:                                          # iki ucu merkeze topla
        P = np.concatenate([np.repeat(P[:1].mean(1, keepdims=True), nu + 1, 1), P, np.repeat(P[-1:].mean(1, keepdims=True), nu + 1, 1)])
        W = np.concatenate([[0], np.linspace(0.02, 0.98, nv + 1), [1]])
        nv += 2
    p = Part()
    p.name, p.mat, p.bone, p.solid, p.den, p.skin, p.flat, p.nu, p.nv, p.cu, p.cv, p.sheen, p.share = name, mat, BONE, solid, den, skin, flat, nu, nv, cu, cv, sheen, share or name
    p.P = P.reshape(-1, 3)
    p.uv = np.stack(np.meshgrid(U, W), -1).reshape(-1, 2)
    du = np.linalg.norm(np.diff(P, axis=1), axis=2).sum(1).max()
    dv = np.linalg.norm(np.diff(P, axis=0), axis=2).sum(0).max()
    p.size = (du, dv)
    i = np.arange(nv)[:, None] * (nu + 1) + np.arange(nu)[None]
    F = np.stack([i, i + 1, i + nu + 2, i + nu + 1], -1).reshape(-1, 4)
    # yön
    a, b, c, d = (p.P[F[:, k]] for k in range(4))
    fnm = np.cross(c - a, d - b)
    ctr = (a + b + c + d) / 4
    if out is not None:
        s = (fnm @ np.asarray(out, float)).sum()
    else:
        s = np.einsum('ij,ij->i', fnm, ctr - p.P.mean(0)).sum()
    if s < 0:
        F = F[:, ::-1]
    p.F = F
    q = p.P if obj is None else (np.c_[p.P, np.ones(len(p.P))] @ np.asarray(obj).T)[:, :3]
    p.oco = q
    PARTS.append(p)
    return p


def frames(ctrl, up):
    """Eğri boyunca konum + (yan, üst) eksenleri veren işlev"""
    up = np.asarray(up, float)

    def at(t):
        T = nrm(tab(ctrl, min(1, t + 0.01)) - tab(ctrl, max(0, t - 0.01)))
        N = nrm(up - T * up.dot(T))
        return tab(ctrl, t), np.cross(T, N), N
    return at


def tube(name, ctrl, rad, mat, nu=12, nv=8, up=(0, 0, 1), e=2.0, caps=True, **kw):
    """rad: tek sayı ya da eğri boyunca [(yan, üst)…] / [r…]"""
    kw.setdefault('minu', 5)
    fr = frames(ctrl, up)
    R = np.full((2, 2), rad, float) if np.ndim(rad) == 0 else np.array([(r, r) if np.ndim(r) == 0 else r for r in rad], float)

    def fn(u, v):
        c, B, N = fr(v)
        rx, ry = tab(R, v)
        a = 2 * PI * u
        return c + B * rx * spow(math.cos(a), 2 / e) + N * ry * spow(math.sin(a), 2 / e)
    return grid(name, fn, nu, nv, mat, cu=True, caps=caps, **kw)


def ring(name, pts, r, mat, nu=6, up=(0, 0, 1), e=2.0, nv=None, **kw):
    """Kapalı halka boyunca boru (kalkan kenarı, geme halkası)"""
    pts = np.asarray(pts, float)
    m = len(pts)
    rx, ry = (r, r) if np.ndim(r) == 0 else r

    def at(v):
        x = (v % 1) * m
        i = int(x) % m
        f = x - int(x)
        a, b, c, d = pts[(i - 1) % m], pts[i], pts[(i + 1) % m], pts[(i + 2) % m]
        return 0.5 * (2 * b + (c - a) * f + (2 * a - 5 * b + 4 * c - d) * f * f + (-a + 3 * b - 3 * c + d) * f ** 3)

    def fn(u, v):
        c = at(v)
        T = nrm(at(v + 0.002) - at(v - 0.002))
        N = nrm(np.asarray(up, float) - T * np.dot(up, T))
        B = np.cross(T, N)
        a = 2 * PI * u
        return c + B * rx * spow(math.cos(a), 2 / e) + N * ry * spow(math.sin(a), 2 / e)
    kw.setdefault('minu', 4)
    kw.setdefault('minv', 10)
    return grid(name, fn, nu, nv or m, mat, cu=True, cv=True, **kw)


def frame(o, z, x_hint=(1, 0, 0)):
    """Yerel → dünya 4×4: z ekseni verilen yön"""
    z = nrm(z)
    x = np.asarray(x_hint, float)
    x = x - z * x.dot(z)
    if np.linalg.norm(x) < 1e-4:
        x = np.cross((0, 1, 0), z)
    x = nrm(x)
    M = np.eye(4)
    M[:3, 0], M[:3, 1], M[:3, 2], M[:3, 3] = x, np.cross(z, x), z, o
    return M


def ap(M, p):
    return M[:3, :3] @ np.asarray(p, float) + M[:3, 3]


def lathe(name, prof, M, mat, nu=24, nv=None, sq=(1, 1), curve=True, **kw):
    """prof: [(yarıçap, z)…] M'nin z ekseni çevresinde; sq: x/y basıklığı"""
    pr = np.asarray(prof, float)

    def fn(u, v):
        if curve:
            r, z = tab(pr, v)
        else:
            x = v * (len(pr) - 1); i = min(int(x), len(pr) - 2)
            r, z = pr[i] + (pr[i + 1] - pr[i]) * (x - i)
        a = 2 * PI * u
        return ap(M, (r * math.cos(a) * sq[0], r * math.sin(a) * sq[1], z))
    kw.setdefault('minu', 6)
    kw.setdefault('minv', max(1, len(pr) - 1))
    return grid(name, fn, nu, nv or (len(pr) - 1) * (3 if curve else 1), mat, cu=True, **kw)


def ball(name, c, r, mat, nu=10, nv=6, M=None, **kw):
    R = np.eye(3) if M is None else M[:3, :3]
    r = np.asarray((r, r, r) if np.ndim(r) == 0 else r, float)

    def fn(u, v):
        th, ph = PI * (v - 0.5), 2 * PI * u
        return np.asarray(c, float) + R @ (r * A(math.cos(th) * math.cos(ph), math.cos(th) * math.sin(ph), math.sin(th)))
    return grid(name, fn, nu, nv, mat, cu=True, minu=5, minv=3, **kw)


def dome(name, c, n, r, h, mat='trim', nu=8, nv=3, **kw):
    """Perçin / kabara: yüzeye oturan yarım küre"""
    M = frame(c, n)

    def fn(u, v):
        th, a = PI / 2 * v, 2 * PI * u
        return ap(M, (r * math.cos(th) * math.cos(a), r * math.cos(th) * math.sin(a), h * math.sin(th)))
    return grid(name, fn, nu, nv, mat, cu=True, out=n, minu=5, minv=2, **kw)


def chain(ctrl, rads, t, ang, s=1.0, e=2.0):
    """Boyun/baş kesitinin halkasında nokta; ang = 90° tepe"""
    c, B, N = frames(ctrl, (0, 0, 1))(t)
    rx, ry = tab(rads, t)
    a = math.radians(ang)
    return c + B * rx * s * spow(math.cos(a), 2 / e) + N * ry * s * spow(math.sin(a), 2 / e)


_EL = {}


def yontu_el():
    """Kapalı eldiven: askerlerin eliyle aynı alan (art/gorsel/asker.py el_alani), kabza kola dik. → {ayrıntı: (köşe, üçgen, uv, ölçü)}"""
    if _EL: return _EL
    import bpy
    sys.path.insert(0, os.path.join(ROOT, 'art', 'gorsel'))
    import asker as K
    egik, K.EGIK = K.EGIK, 0.0
    al = K.el_alani(True, 0.0017, 0.0013)
    for y_ in (.0205, 0, -.0205): al.cikar(K.kapsul((-.0202, y_, .020), (-.0192, y_, .080), .0009), .0016)      # el sırtı dikişleri
    al.kabart(lambda x, y, z: .0011 * (1 - 2 * np.abs(K.gurultu(x * 26, y * 26, z * 70, 1, 77, 2))) * (.35 + 1.1 * np.exp(-((z - .004) / .016) ** 2)))
    al.kes(K.yarim((0, 0, 0.001), (0, 0, 1)))        # bilek zincirin içinde biter
    V, F = al.ag(1); K.EGIK = egik
    me = bpy.data.meshes.new('el'); me.from_pydata(np.asarray(V).tolist(), [], np.asarray(F).tolist()); me.update()
    o = bpy.data.objects.new('el', me); bpy.context.scene.collection.objects.link(o)
    bpy.ops.object.select_all(action='DESELECT'); bpy.context.view_layer.objects.active = o; o.select_set(True)
    for k, hedef in (('hi', 7600), ('lo', 1500)):
        m = o.modifiers.new('d', 'DECIMATE'); m.ratio = min(1, hedef / len(o.data.loop_triangles or o.data.polygons)); m.use_collapse_triangulate = True
        bpy.ops.object.modifier_apply(modifier='d')
        if k == 'hi':
            bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT')
            bpy.ops.uv.smart_project(angle_limit=math.radians(72), island_margin=0.006); bpy.ops.object.mode_set(mode='OBJECT')
        me = o.data; n = len(me.loops)
        vi, uv, co = np.empty(n, np.int32), np.empty(n * 2, np.float32), np.empty(len(me.vertices) * 3, np.float32)
        me.loops.foreach_get('vertex_index', vi); me.uv_layers[0].data.foreach_get('uv', uv); me.vertices.foreach_get('co', co)
        uv, co = uv.reshape(-1, 2), co.reshape(-1, 3).astype(float)
        key = np.c_[vi, np.round(uv * 1e5).astype(np.int64)]
        _, ilk, ters = np.unique(key, axis=0, return_index=True, return_inverse=True)
        T = ters.ravel().reshape(-1, 3); P, U = co[vi[ilk]], np.clip(uv[ilk], 0, 1)
        a, b, c = P[T[:, 0]], P[T[:, 1]], P[T[:, 2]]; ua, ub, uc = U[T[:, 0]], U[T[:, 1]], U[T[:, 2]]
        alan = np.linalg.norm(np.cross(b - a, c - a), axis=1).sum(); uvalan = np.abs(np.cross(ub - ua, uc - ua)).sum()
        _EL[k] = (P, T, U, float(math.sqrt(alan / max(uvalan, 1e-9))))
    bpy.data.objects.remove(o, do_unlink=True)
    return _EL


def kati(name, P, T, uv, size, mat, den=1.0):
    """Izgara olmayan ağ: üçgen, dördüncü köşesi üçüncüsüyle aynı dörtgen olarak tutulur"""
    p = Part()
    p.name, p.mat, p.bone, p.solid, p.den, p.skin, p.flat, p.nu, p.nv, p.cu, p.cv, p.sheen, p.share = name, mat, BONE, 0, den, None, False, 0, 0, False, False, 0, name
    p.P, p.uv, p.F, p.size, p.oco = P, uv, T[:, [0, 1, 2, 2]], (size, size), P
    PARTS.append(p)
    return p


# ---- yumuşak kemik ağırlıkları
def ss(a, b, x):
    x = min(1, max(0, (x - a) / (b - a)))
    return x * x * (3 - 2 * x)


_NS = np.array([tab(NECK, t) for t in np.linspace(0, 1, 200)])


def neck_t(p):
    return np.argmin(np.linalg.norm(_NS - p, axis=1)) / 199


def neck_w(t):
    """Boyun eğrisindeki yere göre iki kemik"""
    names = ['root', 'n1', 'n2', 'n3', 'head']
    piv = [-0.2, *NT, 1.02]
    for i in range(4, 0, -1):
        if t > piv[i] - 0.13:
            return names[i - 1], names[i], ss(piv[i] - 0.13, piv[i] + 0.13, t)
    return 'root', 'root', 0.0


def neck_skin(p):
    return (*neck_w(neck_t(p)), 0.0)


# ================================================================ at: boyun, yele, baş, dizgin
def build_horse():
    global BONE
    BONE = 'n1'
    grid('neck', lambda u, v: chain(NECK, NECK_R, v, 360 * u), 28, 16, 'coat', cu=True, skin=neck_skin, den=0.8, minu=12, minv=8)

    # Kaparison: boynun yanlarını sarar, tepeyi yeleye açık bırakır; üst kenarı altın bordürlü ve hafif dalgalı
    def cloth(u, v, s=1.085):
        t = -0.02 + 0.80 * v
        a = 118 + 304 * u
        k = abs(2 * u - 1)                            # 1 = üst kenar
        fold = 0.012 * math.sin(v * 22 + u * 5) * (1 - k) + 0.010 * math.sin(u * 40 + v * 3) * (1 - v) * (1 - k ** 6)
        return chain(NECK, NECK_R, t, a, s + fold + 0.02 * v)
    grid('ncloth', cloth, 48, 26, 'cloth', solid=0.006, skin=neck_skin, den=1.0, out=None, minu=22, minv=12, sheen=255)
    for nm, u0, u1 in (('a', 0.0, 0.035), ('b', 0.965, 1.0)):
        grid('nborder' + nm, lambda u, v, u0=u0, u1=u1: cloth(u0 + (u1 - u0) * u, v, 1.10), 3, 40, 'border', solid=0.008, skin=neck_skin, den=1.5, out=(0, -0.3, 1), minu=2, minv=16)
        tube('ncord' + nm, [cloth(u0 if nm == 'a' else u1, v, 1.10) for v in np.linspace(0, 1, 14)], 0.0065, 'trim', 6, 42, skin=neck_skin, den=1.3, minv=16)
    grid('nhem', lambda u, v: cloth(u, 0.965 + 0.035 * v, 1.10), 48, 2, 'border', solid=0.008, skin=neck_skin, den=1.3, out=(0, 0.6, 0.6), minu=22)

    # Boyun zırhı: enseye doğru üst üste binen üç çelik lam
    for k in range(3):
        t0, t1 = 0.755 + 0.075 * k, 0.755 + 0.075 * k + 0.095
        s = 1.16 - 0.012 * k
        f = lambda u, v, t0=t0, t1=t1, s=s: chain(NECK, NECK_R, t0 + (t1 - t0) * v, 8 + 164 * u, s * (1 + 0.035 * math.sin(PI * v) + 0.03 * v) + 0.02 * abs(math.sin(PI * u * 1)) , e=2.15)
        grid(f'crin{k}', f, 26, 5, 'steel', solid=0.005, skin=neck_skin, den=1.5, out=(0, -0.4, 1), minu=12, minv=2)
        tube(f'crinT{k}', [f(u, 0.0) for u in np.linspace(0, 1, 15)], 0.0052, 'steel2', 6, 26, skin=neck_skin, den=1.4, minv=12)
        for a in (0.10, 0.30, 0.70, 0.90):
            p = f(a, 0.25)
            dome(f'crinR{k}{a}', p, nrm(p - tab(NECK, (t0 + t1) / 2)), 0.0075, 0.005, skin=neck_skin)

    # Yele: boynun sağına yatan saç kütlesi + üstünde ince, uçları sivri, aşağı sarkan tutamlar
    rng = random.Random(11)

    def mass(u, v):                                   # u: tepeden sağ alta, v: boyun boyunca; alt kenarı tutam tutam kesik
        t = 0.02 + 0.77 * v
        low = 0.86 + 0.10 * math.sin(v * 61) + 0.07 * math.sin(v * 137 + 1)
        a = 112 - (112 - (12 + 26 * v)) * u * low
        ridge = 0.012 * math.sin(v * 97 + u * 3) * u
        return chain(NECK, NECK_R, t, a, 1.05 + 0.10 * math.sin(PI * min(1, u * 1.15)) + ridge) - A(0, 0.035 * u * u, 0.02 * u * u)
    grid('manebase', mass, 14, 90, 'manebase', skin=neck_skin, den=1.6, out=(0.5, -0.2, 1), minu=6, minv=34)
    n = 430 if Q == 1 else 120
    for i in range(n):
        t = 0.02 + 0.775 * ((i + rng.random()) / n) ** 1.3
        side = 1 if rng.random() < 0.94 else -1
        L = rng.uniform(0.33, 0.43) * (1.12 - 0.42 * t) * (1 if side > 0 else 0.42)
        w = rng.uniform(0.018, 0.028) * (1 if Q == 1 else 1.7)
        a0 = PI / 2 + side * math.radians(rng.uniform(12, 30))      # kök: tepenin öte yanından başlayıp üstünden aşar
        layer = rng.uniform(0.0, 0.018)
        c, B, N = frames(NECK, (0, 0, 1))(t)
        T = np.cross(N, B)
        rx, ry = tab(NECK_R, t)
        fall, curl, ph = rng.uniform(0.125, 0.155), rng.uniform(-0.007, 0.007), rng.uniform(0, 6)
        pts = []
        for k in range(8):
            f = k / 7
            ang = a0 - side * L * f / (0.5 * (rx + ry))
            rr = 1.060 + layer + 0.050 * math.sin(PI * min(1, f * 1.4)) + 0.075 * f        # ucu, arkadakinin dibini örter
            pts.append(c + B * rx * rr * math.cos(ang) + N * ry * rr * math.sin(ang) - T * (fall * f * f + curl * math.sin(f * 4 + ph)))

        def fn(u, v, pts=pts, w=w, c=c):
            p = tab(pts, v)
            T_ = nrm(tab(pts, min(1, v + 0.05)) - tab(pts, max(0, v - 0.05)))
            o = nrm(p - c)
            sd = nrm(np.cross(T_, o))
            s = 2 * u - 1
            ww = w * (0.72 + 0.28 * math.sin(PI * min(1, v * 0.9 + 0.1))) * (1 - 0.35 * v * v)
            return p + sd * ww * s + o * 0.16 * ww * (1 - s * s)
        b0, b1, wt = neck_w(t)
        grid(f'mane{i}', fn, 3, 8, 'mane', skin=lambda p, b0=b0, b1=b1, wt=wt, pts=pts, L=L: (b0, b1, wt, min(1, np.linalg.norm(p - pts[0]) / L) ** 1.5 * 0.8),
             den=4.5, share=f'mane{i % MANES}', out=nrm(pts[3] - c), minu=2, minv=5)

    # Baş
    BONE = 'head'
    grid('head', lambda u, v: chain(HEAD, HEAD_R, v, 360 * u), 24, 16, 'coat', cu=True, den=0.6, caps=True, minu=12, minv=8)
    grid('chanfron', lambda u, v: chain(HEAD, HEAD_R, 0.055 + 0.80 * v, 32 + 116 * u, 1.09 + 0.02 * math.sin(PI * u), e=2.2), 20, 18, 'steel', solid=0.005, den=0.9, out=(0, 0.5, 1), minu=10, minv=8)
    grid('chanfT', lambda u, v: chain(HEAD, HEAD_R, 0.055 + 0.80 * v, 84 + 12 * u, 1.135, e=2.2), 3, 18, 'trim', solid=0.004, den=1.0, out=(0, 0.5, 1), minv=8)
    tube('chanfE', [chain(HEAD, HEAD_R, 0.055, a, 1.10, e=2.2) for a in np.linspace(32, 148, 12)], 0.006, 'steel2', 6, 22, den=1.3, minv=10)
    c = chain(HEAD, HEAD_R, 0.20, 90, 1.13)
    lathe('rondel', [(0.052, 0.0), (0.048, 0.010), (0.022, 0.016), (0.0, 0.018)], frame(c, (0, 0.45, 0.9)), 'trim', 20, den=1.2)
    dome('rondelG', c + A(0, 0.006, 0.014), (0, 0.45, 0.9), 0.016, 0.012, 'gem', 10, 4)
    # Başlık kayışları: ense, alın, yanak; tokalı
    for nm, t, s in (('crown', 0.015, 1.10), ('brow', 0.13, 1.075), ('nose', 0.78, 1.08)):
        grid('br_' + nm, lambda u, v, t=t, s=s: chain(HEAD, HEAD_R, t + 0.045 * v, 360 * u, s), 24, 2, 'leather', cu=True, solid=0.005, den=1.3, minu=14)
    for sx in (-1, 1):
        ang = 0 if sx > 0 else 180
        bit = chain(HEAD, HEAD_R, 0.84, ang - sx * 28, 1.10)
        ring(f'bit{sx}', [bit + A(sx * 0.008, 0.030 * math.cos(a), 0.030 * math.sin(a)) for a in np.linspace(0, 2 * PI, 14, endpoint=False)], 0.0055, 'trim', 6, up=(1, 0, 0), nv=20)
        tube(f'cheek{sx}', [chain(HEAD, HEAD_R, t, ang + sx * d, 1.09) for t, d in ((0.84, -26), (0.6, -8), (0.35, 6), (0.08, 14))], [(0.004, 0.013)] * 2, 'leather', 6, 14, up=(1, 0, 0), e=4, den=1.0)
        p = chain(HEAD, HEAD_R, 0.10, ang + sx * 16, 1.13)
        ring(f'buck{sx}', [p + A(sx * 0.004, 0.017 * spow(math.cos(a), 0.4), 0.021 * spow(math.sin(a), 0.4)) for a in np.linspace(0, 2 * PI, 12, endpoint=False)], 0.0036, 'trim', 5, up=(1, 0, 0), nv=16)
        dome(f'bossR{sx}', chain(HEAD, HEAD_R, 0.15, ang + sx * 36, 1.12), (sx, 0.1, 0.5), 0.022, 0.013, 'trim', 14, 4, den=1.2)

        # Kulak: arkadan dışbükey, öne-dışa açık yaprak; kenarı kalın, ucu içe kıvrık
        BONE = 'earL' if sx < 0 else 'earR'
        o = PIVOT[BONE]
        zax, H = nrm((sx * 0.16, 0.10, 1.0)), 0.158
        face = nrm(A(sx * 0.62, 0.78, 0) - zax * np.dot((sx * 0.62, 0.78, 0), zax))      # açıklığın baktığı yön
        side = np.cross(zax, face)

        def ear(u, v, inner=0.0, zax=zax, face=face, side=side, o=o, sx=sx):
            hw = 0.034 * (math.sin(PI * min(1, 0.20 + 0.80 * v ** 0.86)) ** 0.75) * (1 - 0.10 * v) + 0.0012
            a = (u - 0.5) * PI * (1.62 - 0.55 * v)                    # sarma açısı: dipte boru, uçta açık
            p = o + zax * (H * v - 0.012) + side * math.sin(a) * hw * 1.02 - face * (math.cos(a) * hw * 0.85 - 0.012)
            p = p + A(-sx, 0, 0) * 0.030 * v ** 2.6 + face * (0.016 * v * v) + face * inner
            return p
        grid(f'ear{sx}', ear, 18, 14, 'coat', den=1.5, out=-face, solid=0.0055, minu=9, minv=7)
        grid(f'earin{sx}', lambda u, v: ear(0.06 + 0.88 * u, 0.03 + 0.93 * v, 0.0062), 14, 12, 'earin', den=1.2, out=face, minu=7, minv=6)
        BONE = 'head'
    for k in range(9 if Q == 1 else 5):               # perçem: kulakların arasından öne dökülür
        x = -0.034 + 0.068 * k / (8 if Q == 1 else 4)
        b = chain(HEAD, HEAD_R, 0.0, 90, 1.08) + A(x, 0, 0)
        tube(f'fore{k}', [b, b + A(x * 0.3, 0.05, 0.026), b + A(x * 0.7, 0.13, 0.0), b + A(x * 1.0, 0.20, -0.07)], [(0.013, 0.008), (0.015, 0.008), (0.011, 0.005), (0.001, 0.001)], 'mane', 6, 8, den=0.6,
             skin=lambda p, b=b: ('head', 'head', 0, min(1, np.linalg.norm(p - b) / 0.2) * 0.5))

    # Dizgin şeritleri: kemik zinciri (viewmodel.js gemden ele Bezier ile döşer). Ucu gem halkasında ve avuçta biter.
    for s, sx in (('L', -1), ('R', 1)):
        LEN = 0.15 * (N_REIN - 1)

        def rskin(p, s=s):
            x = min(N_REIN - 1.0001, max(0, p[1] / 0.15))
            i = int(x)
            return f'rein{s}{i}', f'rein{s}{i + 1}', x - i, 0.0
        BONE = f'rein{s}0'
        tube(f'rein{s}', [(sx * 3.0, y, 0) for y in np.linspace(0, LEN, 4)], [(0.0105, 0.0030)] * 2, 'leather', 8, 48, e=5, skin=rskin, den=1.4, minu=4, minv=18)
        for k in range(3):
            dome(f'reinR{s}{k}', (sx * 3.0, LEN * (0.02 + 0.016 * k), 0.003), (0, 0, 1), 0.004, 0.003, skin=rskin)


# ================================================================ eyer, bacaklar, sırt örtüsü (aşağı bakınca)
def build_seat():
    global BONE
    BONE = 'root'

    def capar(u, v, off=0.0):
        a = 2 * PI * u
        ca, sa = math.cos(a), math.sin(a)
        t = v
        f = 0.10 + 0.90 * math.sin(t * PI / 2)
        z = -0.85 - 0.40 * t * t - 0.10 * ss(0.7, 1, t) + 0.012 * math.sin(a * 14) * t * t
        return A((0.44 + off) * f * spow(ca, 0.62), -0.09 + (0.80 + off) * f * spow(sa, 0.62), z + off * 0.3)
    grid('capar', capar, 72, 14, 'cloth', cu=True, den=0.45, out=(0, 0, 1), minu=36, minv=8, sheen=255)
    grid('caparB', lambda u, v: capar(u, 0.90 + 0.10 * v, 0.006), 72, 2, 'border', cu=True, den=0.5, out=(0, 0, 1), minu=36)
    ball('seat', (0, -0.10, -0.80), (0.20, 0.29, 0.06), 'leather', 24, 12, den=0.7)

    def pommel(u, v):
        x = (u * 2 - 1) * 0.17
        return A(x, 0.18 - 0.10 * (x / 0.17) ** 2 + 0.07 * v, -0.84 + 0.23 * v - 0.075 * (x / 0.17) ** 2 * v)
    grid('pommel', pommel, 18, 8, 'leather2', solid=0.016, out=(0, -1, 0.2), minu=9, minv=4)
    tube('pommelT', [pommel(u, 1.0) for u in np.linspace(0, 1, 13)], 0.010, 'trim', 8, 24, den=1.2, minv=12)
    dome('pommelB', pommel(0.5, 0.55) + A(0, -0.010, 0), (0, -1, 0.3), 0.034, 0.018, 'trim', 18, 5, den=1.2)
    dome('pommelG', pommel(0.5, 0.55) + A(0, -0.026, 0.004), (0, -1, 0.3), 0.014, 0.010, 'gem', 10, 4)
    for sx in (-1, 1):
        H, K, An = A(sx * 0.10, -0.08, -0.735), A(sx * 0.335, 0.30, -0.955), A(sx * 0.42, 0.16, -1.36)
        tube(f'thigh{sx}', [H, H * 0.62 + K * 0.38 + A(0, 0, 0.020), K], [0.105, 0.098, 0.076], 'steel', 20, 10, den=0.7, minu=10)
        for k in range(3):                            # uyluk lamları
            c, B, N = frames([H, H * 0.62 + K * 0.38 + A(0, 0, 0.020), K], (0, 0, 1))(0.36 + 0.18 * k)
            r = tab([0.105, 0.098, 0.076], 0.36 + 0.18 * k) + 0.005
            tube(f'thighT{sx}{k}', [c + (B * math.cos(a) + N * math.sin(a)) * r for a in np.linspace(-0.5, PI + 0.5, 13)], 0.0045, 'trim', 5, 22, den=0.8, minv=10)
        ball(f'knee{sx}', K + A(0, 0.012, 0.004), (0.084, 0.090, 0.082), 'steel', 18, 10, den=0.8)
        lathe(f'kfan{sx}', [(0.080, 0.0), (0.074, 0.010), (0.030, 0.022), (0, 0.026)], frame(K + A(sx * 0.064, 0, 0), (sx, 0.1, 0.35)), 'steel2', 20, den=0.8)
        ring(f'kfanT{sx}', [ap(frame(K + A(sx * 0.064, 0, 0), (sx, 0.1, 0.35)), (0.080 * math.cos(a), 0.080 * math.sin(a), 0.002)) for a in np.linspace(0, 2 * PI, 16, endpoint=False)], 0.0045, 'trim', 5, up=(sx, 0.1, 0.35), nv=24)
        tube(f'greave{sx}', [K, (K + An) / 2 + A(0, 0.012, 0), An], [0.070, 0.074, 0.050], 'steel', 16, 8, up=(0, 1, 0), den=0.5, minu=9)
        tube(f'sab{sx}', [An + A(0, -0.03, -0.03), An + A(sx * 0.01, 0.10, -0.045), An + A(sx * 0.02, 0.28, -0.075)], [(0.052, 0.045), (0.050, 0.040), (0.012, 0.010)], 'steel2', 12, 8, den=0.5)

    # Bel eteği (faulds): önde üç lam; göğüs plakası bilerek yok (göze girer)
    for k in range(3):
        grid(f'fauld{k}', lambda u, v, k=k: A((0.185 + 0.012 * k + 0.012 * v) * math.cos(PI * u), -0.085 + (0.115 + 0.014 * k + 0.014 * v) * math.sin(PI * u), -0.600 - 0.045 * k - 0.056 * v),
             24, 2, 'steel', solid=0.004, out=(0, 1, 0.3), den=0.7, minu=12)


# ================================================================ kollar
def mirror(sx):
    return np.diag([sx, 1.0, 1.0])


def build_arm(s):
    global BONE
    sx = 1 if s == 'R' else -1
    S, E, W = PIVOT['ua' + s], PIVOT['fa' + s], PIVOT['ha' + s]
    Y = A(0, 1, 0)

    def ax(p, y, r_hint=1):                           # kol ekseninde y konumunda, z ekseni ileri bakan çerçeve
        return frame(p + Y * y, Y, (sx, 0, 0))
    # Üst kol: çelik rerebrace + takım renkli kadife kol ağzı
    BONE = 'ua' + s
    tube('rere' + s, [S, S + Y * 0.14, S + Y * 0.235], [0.074, 0.070, 0.060], 'steel', 20, 6, den=0.6, minu=10)
    lathe('sleeve' + s, [(0.060, 0.195), (0.078, 0.225), (0.076, 0.262), (0.066, 0.285), (0.052, 0.292)], ax(S, 0), 'cloth', 26, 12, den=2.2, minu=14, sheen=255)
    lathe('sleeveT' + s, [(0.067, 0.278), (0.071, 0.284), (0.066, 0.290)], ax(S, 0), 'trim', 24, 3, den=1.2)

    # Dirsek: zincir örgü boşluk + kubbe + yelpaze
    BONE = 'fa' + s
    ball('mail' + s, E, (0.052, 0.062, 0.052), 'mail', 18, 10, den=1.1)
    for k in range(3):
        a0 = -50 + 38 * k
        def lame(u, v, a0=a0, k=k):
            th, ph = math.radians(-125 + 250 * u), math.radians(a0 + 44 * v)
            r = 0.066 + 0.0035 * (k % 2) + 0.003 * math.sin(PI * v)
            return E + A(-sx * 0.004 + sx * r * math.cos(th) * 0.98, r * 1.04 * math.sin(ph), r * math.sin(th) * math.cos(ph)) + A(sx * r * math.cos(th) * (math.cos(ph) - 1), 0, 0)
        grid(f'cout{s}{k}', lame, 26, 5, 'steel', solid=0.0035, out=(sx, 0, 0), den=1.1, minu=13, minv=3)
        tube(f'coutT{s}{k}', [lame(u, 1.0) for u in np.linspace(0, 1, 13)], 0.0030, 'steel2', 5, 22, den=1.0, minv=10)
    Mf = frame(E + A(sx * 0.064, 0.004, 0), (sx, -0.15, 0.1), (0, 0, 1))
    grid('fan' + s, lambda u, v: ap(Mf, ((0.022 + 0.048 * v) * (1 + 0.05 * math.cos(6 * PI * 2 * u) * v) * math.cos(2 * PI * u), (0.022 + 0.040 * v) * (1 + 0.05 * math.cos(6 * PI * 2 * u) * v) * math.sin(2 * PI * u), 0.012 - 0.014 * v * v)),
         36, 5, 'steel2', cu=True, solid=0.003, out=(sx, 0, 0), den=1.3, minu=18, minv=3)
    dome('fanB' + s, ap(Mf, (0, 0, 0.004)), (sx, -0.15, 0.1), 0.026, 0.017, 'trim', 18, 6, den=1.4)

    # Ön kol (vambrace): omurgalı kesit, yan menteşe şeridi, gravürlü altın bantlar, kayış tokaları
    def vamb(u, v, off=0.0):
        a = 2 * PI * u
        y = 0.045 + 0.190 * v
        rx, rz = tab([(0.056, 0.053), (0.0575, 0.052), (0.050, 0.046), (0.041, 0.039)], v)
        ridge = 0.0055 * max(0, math.cos(a)) ** 10    # dış sırt
        return E + A(sx * (rx + ridge + off) * math.cos(a), y, (rz + off) * math.sin(a))
    grid('vamb' + s, vamb, 40, 14, 'steel', cu=True, den=1.6, minu=18, minv=7)
    for k, (v0, v1) in enumerate(((0.0, 0.085), (0.90, 1.0))):
        grid(f'vband{s}{k}', lambda u, v, v0=v0, v1=v1: vamb(u, v0 + (v1 - v0) * v, 0.0030), 40, 2, 'trim' if k else 'steel2', cu=True, solid=0.003, out=None, den=1.8, minu=18)
    for a in (0.25, 0.75):
        grid(f'vseam{s}{a}', lambda u, v, a=a: vamb(a + (u - 0.5) * 0.045, 0.085 + 0.82 * v, 0.0022), 2, 14, 'steel2', solid=0.0022, out=(0, 0, 1 if a < 0.5 else -1), den=1.3, minv=7)
        for k in range(4):
            v = 0.17 + 0.21 * k
            dome(f'vriv{s}{a}{k}', vamb(a, v, 0.003), (0, 0, 1 if a < 0.5 else -1), 0.0045, 0.003)
    for k, v in enumerate((0.32, 0.66)):              # iç yüzde deri kayış ve toka
        grid(f'vstrap{s}{k}', lambda u, v2, v=v: vamb(0.30 + 0.40 * u, v + 0.075 * v2, 0.0032), 14, 1, 'leather', solid=0.0028, out=(-sx, 0, 0), den=1.5, minu=8)
        c = vamb(0.44, v + 0.037, 0.0065)
        ring(f'vbuck{s}{k}', [c + A(0, 0.011 * spow(math.cos(a), 0.4), 0.010 * spow(math.sin(a), 0.4)) for a in np.linspace(0, 2 * PI, 12, endpoint=False)], 0.0021, 'trim', 5, up=(1, 0, 0), nv=14)

    # Eldiven
    BONE = 'ha' + s
    G = W + G_OFF[s]

    def h(x, y, z):                                   # sağ el uzayı (tutuş merkezi 0; sap ekseni z) → model
        return G + A(sx * x, y, z)
    # Bilekte zincir örgü mafsal; dar manşet ön kola bağlıdır (el bükülünce boru gibi havada kalmaz)
    ball('wrist' + s, W + A(0, 0.004, 0), (0.0375, 0.043, 0.0385), 'mail', 16, 8, den=1.4)
    BONE = 'fa' + s
    cuff = [(0.0405, 0.004), (0.0415, -0.012), (0.0455, -0.036), (0.0515, -0.064), (0.0540, -0.074)]
    lathe('cuff' + s, cuff, ax(W, 0), 'steel', 34, 12, sq=(1, 0.94), solid=0.0028, den=1.8, minu=16)
    lathe('cuffT' + s, [(0.0532, -0.0700), (0.0568, -0.0752), (0.0540, -0.0805), (0.0505, -0.0760)], ax(W, 0), 'trim', 34, 6, sq=(1, 0.94), den=1.8, minu=16)
    lathe('cuffB' + s, [(0.0440, -0.026), (0.0470, -0.029), (0.0492, -0.040), (0.0490, -0.043)], ax(W, 0), 'trim', 34, 3, sq=(1, 0.94), out=None, den=1.8, minu=16)
    for k in range(8):
        a = 2 * PI * (k + 0.5) / 8
        dome(f'cuffR{s}{k}', W + A(sx * 0.0508 * math.cos(a), -0.057, 0.0478 * math.sin(a)), (sx * math.cos(a), -0.25, math.sin(a)), 0.0042, 0.0032)
    BONE = 'ha' + s
    # Deri eldiven (yontu) ve üstünde plaka: el çerçevesi x avuç içi, y başparmak, z kol boyunca → tutuş merkezi 0
    KE, GE = 1.12, A(0.030, 0, 0.100)

    def el(x, y, z):
        return h(-(x - GE[0]) * KE, (z - GE[2]) * KE + 0.006, y * KE)
    V, T, U_, boy = yontu_el()['hi' if Q == 1 else 'lo']
    kati('el' + s, np.array([el(*v) for v in V]), T if sx < 0 else T[:, ::-1], U_, boy * KE, 'glove', den=1.15)
    a_, b_, c_ = (PARTS[-1].P[PARTS[-1].F[:, k]] for k in range(3))
    if (np.cross(b_ - a_, c_ - a_) * ((a_ + b_ + c_) / 3)).sum() < 0: PARTS[-1].F = PARTS[-1].F[:, [2, 1, 0, 0]]

    def sirt(u, v, off=0.0):                          # el sırtı: üç yivli tek levha
        return el(-0.0195 - 0.0050 * math.cos((u - .5) * PI) - 0.0045 * math.sin(v * PI) - 0.0030 * abs(math.sin(v * 3 * PI)) ** 6 + 0.013 * abs(2 * u - 1) ** 3 - off, (-0.0425 + 0.085 * u) * (1 - .06 * v), 0.004 + 0.080 * v)
    grid('back' + s, sirt, 22, 18, 'steel', solid=0.0018, out=(sx, 0, 0), den=2.2, minu=10, minv=6)
    tube('backT' + s, [sirt(u, 1.0, 0.0004) for u in np.linspace(0.02, 0.98, 13)], 0.0019, 'steel2', 5, 18, den=1.6, minv=8)
    tube('backB' + s, [sirt(u, 0.0, 0.0004) for u in np.linspace(0.02, 0.98, 13)], 0.0019, 'steel2', 5, 18, den=1.6, minv=8)
    for u in (0.16, 0.5, 0.84):
        dome(f'backR{s}{u}', sirt(u, 0.14, 0.0004), (sx, 0, 0), 0.0032, 0.0022, 'trim', 9, 3)
    G0 = A(0.027, 0, 0.100)

    def bogum(ad, a, k, c, dis_, r):            # iki parmak plakasının arasını eklem boyunca kapatan kavisli lame: bükülen boğumda boşluk açılmaz
        d0, d1 = nrm(k - a), nrm(c - k)
        n0, n1 = (nrm(q - d * d.dot(q)) for q, d in ((nrm(dis_(a, k)), d0), (nrm(dis_(k, c)), d1)))
        yan = nrm(np.cross(d0, n0) + np.cross(d1, n1))

        def yuz(u, v):
            t = min(1, max(0, (v - .18) / .64)); n = nrm(n0 * (1 - t) + n1 * t); w = math.radians(-93 + 186 * u)
            kay = d0 * (min(0, v - .18) * .040) + d1 * (max(0, v - .82) * .040)
            return el(*(k + kay + (n * math.cos(w) * (1 + .05 * math.cos(w) ** 8) + yan * math.sin(w)) * r))
        grid(ad, yuz, 14, 6, 'steel2', solid=0.0012, out=el(*(k + (n0 + n1) * .02)) - el(*k), den=2.0, minu=6, minv=4)
    for i, (f_, b_) in enumerate(((.0315, .97), (.0105, 1.03), (-.0105, .99), (-.0310, .87))):
        rr = (.0101, .0104, .0100, .0088)[i] + .0034
        Y_ = [np.array(p) + G0 + A(0, f_, 0) for p in ((-.0275, 0, -.0060), (-.0180, 0, .0215 * b_), (.0065, 0, .0285 * b_), (.0250, 0, .0085))]
        for j in range(3):
            a, c = Y_[j], Y_[j + 1]
            d = nrm(c - a); dis = nrm((a + c) / 2 - G0 - A(0, f_, 0)); dis = nrm(dis - d * dis.dot(d)); yan = np.cross(d, dis); a, c = a - d * .0010, c - d * .0008

            def pf(u, v, a=a, c=c, dis=dis, yan=yan, rr=rr, j=j):
                w = math.radians(-92 + 184 * u)
                return el(*(a + (c - a) * v + (dis * math.cos(w) * (1 + .05 * math.cos(w) ** 8) + yan * math.sin(w)) * (rr + .0018 * v * v + .0010 * (j == 0))))
            o_ = el(*((a + c) / 2 + dis * .02)) - el(*((a + c) / 2))
            grid(f'fpl{s}{i}{j}', pf, 14, 5, 'steel' if j != 1 else 'steel2', solid=0.0013, out=o_, den=2.0, minu=6, minv=2)
        for j in (1, 2): bogum(f'fpk{s}{i}{j}', Y_[j - 1], Y_[j], Y_[j + 1], lambda a, c, f_=f_: (a + c) / 2 - G0 - A(0, f_, 0), rr + .0031)
        k_ = Y_[0] + nrm(Y_[0] - G0 - A(0, f_, 0)) * (rr + .001)      # boğum
        dome(f'knk{s}{i}', el(*k_), el(*(k_ + A(-.01, 0, .004))) - el(*k_), 0.0080, 0.0050, 'steel2', 12, 5, den=1.8)
    bp = [np.array(p) for p in ((.012, .033, .026), (.030, .046, .058), (.049, .041, .090), (.055, .018, .108))]
    for j in (1, 2): bogum(f'thk{s}{j}', bp[j - 1], bp[j], bp[j + 1], lambda a, c: A(.55, .85, -.1), (.0176, .0162)[j - 1] + .0026)
    for j in range(3):
        a, c = bp[j], bp[j + 1]
        d = nrm(c - a); o0 = A(.55, .85, -.1); dis = nrm(o0 - d * o0.dot(d)); yan = np.cross(d, dis); r0 = (.0176, .0162, .0148)[j]
        o_ = el(*(a + dis * .02)) - el(*a)
        grid(f'thp{s}{j}', lambda u, v, a=a, c=c, dis=dis, yan=yan, r0=r0: el(*(a + (c - a) * (v * 1.0 - .02) + (dis * math.cos(math.radians(-88 + 176 * u)) + yan * math.sin(math.radians(-88 + 176 * u))) * (r0 + .0014 * v * v))),
             14, 5, 'steel' if j != 1 else 'steel2', solid=0.0013, out=o_, den=2.0, minu=6, minv=2)


# ================================================================ mızrak
def build_lance():
    global BONE
    BONE = 'lance'
    O = PIVOT['lance']
    M = np.eye(4); M[:3, 3] = O
    inv = np.linalg.inv(M)
    prof = [(0.0200, -0.60), (0.0235, -0.42), (0.0215, -0.20), (0.0166, -0.08), (0.0166, 0.09), (0.0225, 0.22), (0.0275, 0.40), (0.0250, 0.95), (0.0205, 1.55), (0.0172, 2.04)]
    zs = np.linspace(-0.60, 2.04, 34)
    px, py = [p[1] for p in prof], [p[0] for p in prof]
    rad = lambda z: float(np.interp(z, px, py))
    lathe('shaft', [(rad(z), z) for z in zs], M, 'shaft', 18, 40, obj=inv, den=1.25, curve=False, minu=9, minv=16)
    # Deri sargı (tutuş) ve arka denge topuzu
    def wrap(u, v):
        z = -0.115 + 0.215 * v
        r = rad(z) + 0.0020 + 0.0009 * math.sin(2 * PI * (v * 15 - u))
        return ap(M, (r * math.cos(2 * PI * u), r * math.sin(2 * PI * u), z))
    grid('wrap', wrap, 16, 60, 'leather', cu=True, den=1.5, minu=8, minv=24)
    lathe('butt', [(0.0205, -0.575), (0.0265, -0.585), (0.030, -0.612), (0.026, -0.645), (0.012, -0.672), (0.0, -0.676)], M, 'steel', 18, 12, den=0.7)
    for z in (-0.560, -0.122, 0.106, 1.985):
        r = rad(z)
        lathe(f'lring{z}', [(r - 0.001, z - 0.0105), (r + 0.0050, z - 0.0085), (r + 0.0062, z), (r + 0.0050, z + 0.0085), (r - 0.001, z + 0.0105)], M, 'trim', 18, 6, den=1.5, minu=9)
    # El siperi (vamplate): arkaya açık çan, içi görünür
    vp = [(0.0250, 0.182), (0.0290, 0.172), (0.0360, 0.152), (0.0440, 0.134), (0.0465, 0.128)]
    lathe('vamp', vp, M, 'steel', 40, 14, solid=0.0030, den=1.3, minu=18, minv=6)
    lathe('vampT', [(0.0450, 0.1310), (0.0485, 0.1285), (0.0482, 0.1235), (0.0452, 0.1258)], M, 'steel2', 40, 6, den=1.4, minu=18)
    lathe('vampB', [(0.0318, 0.1650), (0.0338, 0.1630), (0.0372, 0.1535), (0.0376, 0.1515)], M, 'trim', 40, 3, out=None, den=1.3, minu=18)
    for k in range(6):
        a = 2 * PI * k / 6
        dome(f'vampR{k}', ap(M, (0.0415 * math.cos(a), 0.0415 * math.sin(a), 0.1405)), (math.cos(a), math.sin(a), 0.6), 0.0036, 0.0028)
    # Temren: yiv kovanı, yan demirleri, keskin elmas kesitli yaprak ağız
    lathe('socket', [(0.0185, 1.985), (0.0200, 2.000), (0.0165, 2.080), (0.0135, 2.125), (0.0170, 2.140), (0.0130, 2.155)], M, 'steel', 18, 14, den=1.5, minu=9)
    for sx in (-1, 1):
        tube(f'langet{sx}', [ap(M, (0, sx * (rad(z) + 0.0012), z)) for z in (1.66, 1.80, 1.98)], [(0.0030, 0.0024), (0.0078, 0.0026), (0.0085, 0.0026)], 'steel2', 6, 6, up=(0, 1, 0), e=4, den=1.2)
        for z in (1.70, 1.81, 1.92):
            dome(f'lriv{sx}{z}', ap(M, (0, sx * (rad(z) + 0.0034), z)), (0, sx, 0), 0.0036, 0.0026)
        # yan kanatlar: mızrak fazla saplanmasın diye
        grid(f'lug{sx}', lambda u, v, sx=sx: ap(M, (sx * (0.012 + 0.040 * v), 0.0045 * (1 - 0.8 * v) * math.cos(2 * PI * u), 2.075 + 0.020 * v + 0.013 * (1 - 0.65 * v) * math.sin(2 * PI * u))),
             8, 5, 'trim', cu=True, den=1.4, minu=5, minv=3, caps=True)
    def blade(u, v):
        w = 0.0125 + 0.029 * math.sin(PI * min(1, (v * 1.02) ** 0.55 * 0.985 + 0.015)) ** 1.15
        if v > 0.34:
            w = (0.0125 + 0.029) * (1 - ((v - 0.34) / 0.66) ** 1.55) * 0.985 + 0.0006
        t = 0.0098 * (1 - v ** 1.8) + 0.0006
        k = [(1, 0), (0, 1), (-1, 0), (0, -1), (1, 0)][min(4, int(round(u * 4)))]
        return ap(M, (w * k[0], t * k[1], 2.150 + 0.335 * v))
    p = grid('blade', blade, 4, 20, 'blade', cu=True, flat=True, den=2.0, minu=4, minv=9)
    PIVOT['tip'] = ap(M, (0, 0, 2.485))

    # Flama: kırlangıç kuyruk, kemik zinciriyle savrulur
    hoist, fly = 0.27, 0.60

    def pen(u, v):
        s = v * 2 - 1
        x = u * fly * (1 - 0.34 * (1 - abs(s)) ** 1.3 * u ** 2)
        half = hoist / 2 * (1 - 0.30 * u)
        return ap(M, (0.004 * math.sin(u * 9 + s), -0.017 - x, PEN_Z + s * half))

    def pskin(q):
        x = max(0, O[1] - 0.017 - q[1])
        i = min(2, int(x / 0.16))
        return f'pen{i}', f'pen{i + 1}', min(1, (x - PEN_X[i]) / 0.16) if x < PEN_X[3] else 1.0, min(1, x / fly) * 0.9
    grid('pennon', pen, 26, 12, 'pennon', solid=0.0016, skin=pskin, out=(1, 0, 0), den=1.0, minu=12, minv=6, sheen=120)
    for v in (0.0, 1.0):
        tube(f'penT{v}', [pen(u, v) for u in np.linspace(0, 1, 12)], 0.0035, 'trim', 5, 24, skin=pskin, den=0.8, up=(1, 0, 0), minu=4, minv=12)
    for z in (-0.115, 0, 0.115):                      # sapa bağlayan halkalar
        r = rad(PEN_Z + z) + 0.003
        lathe(f'pent{z}', [(r, PEN_Z + z - 0.006), (r + 0.003, PEN_Z + z), (r, PEN_Z + z + 0.006)], M, 'leather', 14, 3, den=1.0)


# ================================================================ kalkan
SH_W, SH_H = 0.43, 0.56


def build_shield():
    global BONE
    BONE = 'shield'
    E, W = PIVOT['faL'], PIVOT['haL']
    # kalkan uzayı: x = ele doğru (+Y), y = yukarı, z = dışa (-X)
    M = np.eye(4)
    M[:3, 0], M[:3, 1], M[:3, 2] = (0, 1, 0), (0, 0, 1), (1, 0, 0)
    M[:3, 2] = np.cross(M[:3, 0], M[:3, 1]) * 1.0
    if M[0, 2] > 0:
        M[:3, 2] *= -1
    M[:3, 3] = (E[0] - 0.104, E[1] + 0.205, E[2] + 0.005)
    inv = np.linalg.inv(M)
    n = M[:3, 2]

    def hw(t):
        return SH_W / 2 * (1 if t < 0.36 else max(0.0, math.cos((t - 0.36) / 0.64 * PI / 2)) ** 0.72)

    def face(u, v, off=0.0):
        x = (u * 2 - 1) * hw(v)
        y = SH_H * (0.43 - v) + 0.012 * math.cos((u * 2 - 1) * PI / 2) * (1 - min(1, v * 3))
        return A(x, y, 0.045 * (1 - (x / (SH_W / 2)) ** 2) + off)
    # ön yüz: dörtlü arma; arka yüz: kalaslar + takım renkli boyalı kenar
    grid('shface', lambda u, v: ap(M, face(u, v)), 26, 30, 'heraldry', obj=inv, out=n, den=1.35, minu=12, minv=14)
    grid('shback', lambda u, v: ap(M, face(u, v, -0.014)), 26, 30, 'shback', obj=inv, out=-n, den=1.55, minu=12, minv=14)
    outline = [face(i / 14, 0) for i in range(15)] + [face(1, j / 18) for j in range(1, 19)] + [face(0, 1 - j / 18) for j in range(1, 18)]
    outline = [ap(M, p + A(0, 0, -0.006)) for p in outline]
    ring('shrim', outline, (0.0105, 0.0150), 'steel2', 8, up=n, nv=96, den=1.5, minu=5)
    # Ön: sekiz kollu güneş kabartması, göbek, taş, perçinler
    c = face(0.5, 0.40)
    def star(u, v):
        k = (u * 16) % 2
        r = 0.055 + 0.085 * (1 - min(k, 2 - k))
        a = 2 * PI * u + PI / 2
        rr = r * (1 - v)
        x, y = c[0] + rr * math.cos(a), c[1] + rr * math.sin(a)
        zf = 0.045 * (1 - (x / (SH_W / 2)) ** 2)
        return ap(M, (x, y, zf + 0.004 + 0.020 * v))
    grid('shstar', star, 16, 3, 'trim', cu=True, flat=True, out=n, den=1.3, minu=16, minv=1)
    Mb = M.copy(); Mb[:3, 3] = ap(M, c)
    lathe('shboss', [(0.062, 0.012), (0.060, 0.022), (0.040, 0.036), (0.030, 0.046), (0.0, 0.050)], Mb, 'trim', 28, 12, out=n, den=1.5, minu=14)
    dome('shgem', ap(Mb, (0, 0, 0.045)), n, 0.020, 0.013, 'gem', 14, 5)
    ring('shgemT', [ap(Mb, (0.0215 * math.cos(a), 0.0215 * math.sin(a), 0.046)) for a in np.linspace(0, 2 * PI, 14, endpoint=False)], 0.0032, 'trim', 5, up=n, nv=18)
    rv = [(i / 8, 0.055) for i in range(1, 8)] + [(0.075, j / 11) for j in range(2, 9)] + [(0.925, j / 11) for j in range(2, 9)]
    for i, (u, v) in enumerate(rv):
        dome(f'shriv{i}', ap(M, face(u, v, 0.001)), n, 0.0085, 0.006, 'trim', 9, 3)
        if i % 2 == 0:
            dome(f'shrivb{i}', ap(M, face(u, v, -0.0145)), -n, 0.0070, 0.0035, 'steel2', 8, 2)
    # Arka: kapitone deri yastık, iki demir kuşak, kol kayışı ve tutamak
    fy = (E[2] - M[2, 3])                             # ön kol ekseninin kalkandaki yüksekliği
    def pad(u, v):
        x, y = (u * 2 - 1), (v * 2 - 1)
        ed = (1 - abs(x) ** 5) * (1 - abs(y) ** 5)
        X, Y_ = -0.035 + 0.112 * x, fy + 0.078 * y
        q = 0.0035 * abs(math.sin(PI * (x * 2.5 + y * 2)) * math.sin(PI * (x * 2.5 - y * 2))) ** 0.5
        zf = 0.045 * (1 - (X / (SH_W / 2)) ** 2) - 0.0145
        return ap(M, (X, Y_, zf - (0.013 * max(0, ed) ** 0.35 + q * ed)))
    grid('shpad', pad, 30, 22, 'leather2', out=-n, den=1.7, minu=12, minv=9)
    for y, w_ in ((0.175, 0.93), (-0.150, 0.80)):
        def bar(u, v, y=y, w_=w_):
            t = 0.43 - y / SH_H
            x = (u * 2 - 1) * hw(t) * w_
            zf = 0.045 * (1 - (x / (SH_W / 2)) ** 2) - 0.0145
            return ap(M, (x, y + (v - 0.5) * 0.026, zf - 0.0030))
        grid(f'shbar{y}', bar, 24, 2, 'steel2', solid=0.003, out=-n, den=1.4, minu=10)
        for u in (0.05, 0.27, 0.5, 0.73, 0.95):
            dome(f'shbr{y}{u}', bar(u, 0.5) - n * 0.0005, -n, 0.0062, 0.0040, 'steel2', 8, 3)
    # Kol kayışı: ön kolu sarar
    aL = ap(inv, E + A(0, 0.115, 0))
    def strap(u, v):
        a = PI * u
        X = aL[0] + (v - 0.5) * 0.034
        zf = 0.045 * (1 - (X / (SH_W / 2)) ** 2) - 0.0150
        dep = zf - aL[2] + 0.063
        return ap(M, (X, aL[1] + 0.072 * spow(math.cos(a), 0.9), zf - dep * spow(math.sin(a), 0.62)))
    grid('shstrap', strap, 26, 2, 'leather', solid=0.0038, out=-n, den=1.8, minu=13)
    b = strap(0.36, 0.5)
    Mk = frame(b - n * 0.004, -n + A(0, 0, 0.55), (0, 1, 0))
    ring('shbuck', [ap(Mk, (0.024 * spow(math.cos(a), 0.35), 0.015 * spow(math.sin(a), 0.35), 0)) for a in np.linspace(0, 2 * PI, 16, endpoint=False)], 0.0030, 'trim', 6, up=Mk[:3, 2], nv=22, den=1.4)
    for k in (0.012, 0.988):
        dome(f'shsr{k}', strap(k, 0.5) - n * 0.004, -n, 0.0080, 0.0045, 'trim', 9, 3)
    # Tutamak: yumruğun içinden geçen kalın deri
    g = ap(inv, W + G_OFF['L'])
    zf = lambda X: 0.045 * (1 - (X / (SH_W / 2)) ** 2) - 0.0150
    zg = zf(g[0])
    yol = [(0.146, zg - 0.0030), (0.120, zg - 0.0032), (0.100, zg - 0.012), (0.078, g[2] + 0.026), (0.045, g[2] + 0.002)]
    tube('shgrip', [ap(M, (g[0], g[1] + y_, z_)) for y_, z_ in yol] + [ap(M, (g[0], g[1] - y_, z_)) for y_, z_ in yol[::-1]],
         [(0.0185, 0.0036), (0.0190, 0.0036), (0.0190, 0.0040), (0.0175, 0.0062), (0.0140, 0.0110), (0.0140, 0.0110), (0.0175, 0.0062), (0.0190, 0.0040), (0.0190, 0.0036), (0.0185, 0.0036)],
         'leather', 10, 34, up=tuple(n), e=3, den=1.6, minu=6, minv=18)
    for y_ in (0.131, -0.131):                        # kayışın ucunu tahtaya basan demir lama
        def lama(u, v, y_=y_):
            x = (u - 0.5) * 0.066
            return ap(M, (g[0] + x, g[1] + y_ + (v - 0.5) * 0.019, zf(g[0] + x) - 0.0020 - 0.0062 * min(1, max(0, 1.62 - abs(x) / 0.0165)) ** 0.6))
        grid(f'shgm{y_}', lama, 14, 2, 'steel2', solid=0.0026, out=-n, den=1.8, minu=10)
        for sx in (-1, 1):
            dome(f'shgr{y_}{sx}', ap(M, (g[0] + sx * 0.0285, g[1] + y_, zf(g[0] + sx * 0.0285) - 0.0044)), -n, 0.0058, 0.0036, 'trim', 9, 3)


# ================================================================ yetenek eşyası: savaş borusu ve sancak
# Dokuları var olan parçalarla ortaktır (share): atlasın yerleşimi ve pişmiş dokular değişmez.
def build_items():
    global BONE
    BONE = 'horn'                                     # sol yumrukta öküz boynuzu: ağızlık başparmak yanında (+z), ağzı ileri-yukarı kıvrık
    O = PIVOT['horn']
    path = [O + A(0, y, z) for y, z in ((0.030, 0.215), (0.008, 0.130), (0.000, 0.045), (0.000, -0.045), (0.018, -0.135), (0.062, -0.215), (0.128, -0.275))]
    rad_ = [0.0080, 0.0125, 0.0165, 0.0205, 0.0270, 0.0350, 0.0440]
    fr = frames(path, (0, 1, 0))

    def horn(u, v, off=0.0):
        c, B, N = fr(v)
        a = 2 * PI * u
        rr = tab(rad_, v) * (1 + 0.018 * math.sin(v * 46) * v) + off
        return c + (B * math.cos(a) + N * math.sin(a)) * rr
    grid('hornB', horn, 18, 22, 'leather', cu=True, solid=0.0030, den=1.0, minu=11, minv=11, share='seat')
    for k, (v0, v1, o) in enumerate(((0.000, 0.045, 0.0030), (0.270, 0.300, 0.0022), (0.690, 0.722, 0.0026), (0.945, 1.0, 0.0030))):
        grid(f'hornT{k}', lambda u, v, v0=v0, v1=v1, o=o: horn(u, v0 + (v1 - v0) * v, o + 0.0018 * math.sin(PI * v)), 18, 2, 'trim', cu=True, den=1.0, minu=11, minv=2, share='chanfE')
    lathe('hornM', [(0.0125, 0.020), (0.0135, 0.012), (0.0095, 0.002), (0.0085, -0.006)], frame(path[0], path[0] - path[1]), 'trim', 16, 6, den=1.0, minu=9, share='chanfE')
    c0, c1 = horn(0.75, 0.29, 0.003), horn(0.75, 0.70, 0.003)            # askı kayışı
    tube('hornS', [c0, c0 * 0.7 + c1 * 0.3 + A(0, -0.075, -0.01), c0 * 0.3 + c1 * 0.7 + A(0, -0.085, -0.01), c1], [(0.0055, 0.0018)] * 2, 'glove', 6, 14, up=(1, 0, 0), e=4, den=1.0, minv=8, share='br_nose')

    BONE = 'sancak'                                   # saptaki ara çubuktan aşağı dökülen kırlangıç kuyruklu sancak
    O = PIVOT['sancak']
    W2, H = 0.205, 0.86

    def cloth(u, v):                                  # u: aşağı (flamanın boyu), v: sağa
        s = v * 2 - 1
        z = -0.020 - H * u * (1 - 0.20 * (1 - abs(s)) ** 1.2 * u ** 3)
        return O + A(s * W2 * (1 - 0.04 * u), 0.034 + (0.010 + 0.016 * u) * math.sin(s * 5.2 + u * 3.0) + 0.010 * math.sin(u * 8), z)
    grid('sancakC', cloth, 20, 12, 'pennon', solid=0.0018, out=(0, -1, 0), den=1.0, minu=14, minv=8, sheen=160, share='pennon',
         skin=lambda q: ('sancak', 'sancak', 0.0, min(1, max(0, (O[2] - q[2]) / H)) ** 1.4))
    tube('sancakR', [O + A(-W2 - 0.035, 0.030, 0), O + A(0, 0.030, 0.004), O + A(W2 + 0.035, 0.030, 0)], 0.0088, 'shaft', 10, 8, den=1.0, share='thigh1')
    for sx in (-1, 1):
        ball(f'sancakK{sx}', O + A(sx * (W2 + 0.040), 0.030, 0), 0.0165, 'trim', 10, 7, den=1.0, share='chanfE')
        tube(f'sancakI{sx}', [O + A(sx * W2 * 0.8, 0.030, 0.004), O + A(sx * W2 * 0.4, 0.024, 0.060), O + A(0, 0.020, 0.105)], 0.0032, 'leather', 5, 8, den=1.0, share='br_nose')
    lathe('sancakH', [(0.0215, 0.020), (0.0265, 0.010), (0.0265, -0.010), (0.0215, -0.020)], frame(O, (0, 0, 1)), 'trim', 16, 4, den=1.0, minu=9, share='chanfE')


def build_parts(q):
    global Q
    Q = q
    PARTS.clear()
    build_horse(); build_seat(); build_arm('R'); build_arm('L'); build_lance(); build_shield(); build_items()
    return list(PARTS)


# ================================================================ UV yerleşimi + diziler
def pack_uv(parts, pad):
    """Her yüzey uv dikdörtgenidir: alanına göre boyutlanıp raflara dizilir."""
    def layout(k):
        R = []
        for i, p in enumerate(parts):
            if p.share != p.name: continue
            w, h = (max(3, math.ceil(x * p.den * k)) for x in p.size)
            rot = h > w
            R.append((i, *((h, w) if rot else (w, h)), rot))
        R.sort(key=lambda r: (-r[2], -r[1]))
        x = y = rowh = 0
        pos = {}
        for i, w, h, rot in R:
            w += 2 * pad; h += 2 * pad
            if w > SIZE:
                return None
            if x + w > SIZE:
                x, y, rowh = 0, y + rowh, 0
            if y + h > SIZE:
                return None
            pos[i] = (x + pad, y + pad, w - 2 * pad, h - 2 * pad, rot)
            x += w; rowh = max(rowh, h)
        return pos
    lo, hi = 50.0, 6000.0
    best = None
    for _ in range(22):
        k = (lo + hi) / 2
        r = layout(k)
        if r: best, lo = r, k
        else: hi = k
    print(f'[fp] UV: {lo:.0f} doku pikseli/m')
    return best


def atlas_uv(p, rect):
    x, y, w, h, rot = rect
    u, v = p.uv[:, 0], p.uv[:, 1]
    if rot:
        u, v = v, 1 - u
    return np.stack([(x + 0.5 + u * (w - 1)) / SIZE, (y + 0.5 + v * (h - 1)) / SIZE], 1)


def smooth_normals(P, F, flat):
    a, b, c, d = (P[F[:, k]] for k in range(4))
    fn = np.cross(c - a, d - b)
    if flat:
        return None, fn / np.maximum(1e-12, np.linalg.norm(fn, axis=1, keepdims=True))
    key = np.round(P * 1e5).astype(np.int64)
    _, inv = np.unique(key, axis=0, return_inverse=True)
    inv = inv.ravel()
    acc = np.zeros((inv.max() + 1, 3))
    for k in range(4):
        np.add.at(acc, inv[F[:, k]], fn)
    N = acc[inv]
    return N / np.maximum(1e-12, np.linalg.norm(N, axis=1, keepdims=True)), None


def expand(p):
    """Parçanın son köşeleri: (P, N, kaynak köşe no, üçgenler); kalınlık verilmişse arka yüz ve kenar şeridi eklenir.
    Son değer: köşe kenar şeridinde mi (orada doku yönü yoktur; gölgelendirici kabartmayı kapatır)."""
    P, F = p.P, p.F
    n_rim = 0
    N, FN = smooth_normals(P, F, p.flat)
    if p.flat:
        src = F.reshape(-1)
        P2, N2 = P[src], np.repeat(FN, 4, 0)
        F2 = np.arange(len(src)).reshape(-1, 4)
    else:
        P2, N2, src, F2 = P, N, np.arange(len(P)), F
    if p.solid:
        n0 = len(P2)
        P2 = np.concatenate([P2, P2 - N2 * p.solid]); N2 = np.concatenate([N2, -N2]); src = np.concatenate([src, src])
        F2 = np.concatenate([F2, F2[:, ::-1] + n0])
        nu, nv = p.nu, p.nv
        edges = []
        if not p.cv: edges += [np.arange(nu + 1), np.arange(nu + 1) + nv * (nu + 1)]
        if not p.cu: edges += [np.arange(nv + 1) * (nu + 1), np.arange(nv + 1) * (nu + 1) + nu]
        for e in edges:                               # kenar: ön ve arka yüzün arasını kapatan şerit
            m = len(e); b = len(P2)
            top, bot = P2[e], P2[e + n0]
            t = np.gradient(top, axis=0)
            rn = np.cross(t, P2[e] - bot)
            # dışa: yüzeyin içine bakan komşu sıradan uzağa
            if e[1] - e[0] == 1:
                nb = e + (nu + 1 if e[0] == 0 else -(nu + 1))
            else:
                nb = e + (1 if e[0] == 0 else -1)
            away = P2[e] - P2[nb]
            sgn = np.sign((rn * away).sum()) or 1
            rn = rn * sgn
            rn /= np.maximum(1e-12, np.linalg.norm(rn, axis=1, keepdims=True))
            P2 = np.concatenate([P2, top, bot]); N2 = np.concatenate([N2, rn, rn]); src = np.concatenate([src, src[e], src[e]])
            i = np.arange(m - 1)
            q = np.stack([b + i, b + i + 1, b + m + i + 1, b + m + i], 1)
            fn = np.cross(P2[q[:, 2]] - P2[q[:, 0]], P2[q[:, 3]] - P2[q[:, 1]])
            if (fn * rn[:-1]).sum() < 0:
                q = q[:, ::-1]
            F2 = np.concatenate([F2, q]); n_rim += 2 * m
    T = np.concatenate([F2[:, [0, 1, 2]], F2[:, [0, 2, 3]]])
    ar = np.linalg.norm(np.cross(P2[T[:, 1]] - P2[T[:, 0]], P2[T[:, 2]] - P2[T[:, 0]]), axis=1)
    return P2, N2, src, T[ar > 1e-10], np.arange(len(P2)) >= len(P2) - n_rim


TEAM_MATS = {'cloth', 'border', 'heraldry', 'pennon', 'shback', 'shaft', 'gem'}


def to_three(P):
    return P[:, [0, 2, 1]] * A(1, 1, -1)


def geometry(pk, level, q, rects, base_img):
    parts = build_parts(q)
    cols = {k: [] for k in ('P', 'N', 'UV', 'EXT', 'SK')}
    idx, base = [], 0
    for p in parts:
        P, N, src, T, rim = expand(p)
        uv = atlas_uv(p, rects[p.share])[src]
        n = len(P)
        b0 = np.full(n, BONES.index(p.bone)); b1 = b0.copy(); w = np.zeros(n); fl = np.zeros(n)
        if p.skin:
            cache = [p.skin(q_) for q_ in p.P]
            b0 = np.array([BONES.index(c[0]) for c in cache])[src]
            b1 = np.array([BONES.index(c[1]) for c in cache])[src]
            w = np.array([c[2] for c in cache])[src]
            fl = np.array([c[3] for c in cache])[src]
        m, rgh = MR.get(p.mat, (0, 0.8))
        team = 255 if p.mat in TEAM_MATS else 128 if p.mat == 'mane' and p.name.startswith('mane') else 0      # 128: tel tel kesilen yele
        cols['P'].append(P); cols['N'].append(N); cols['UV'].append(uv)
        cols['EXT'].append(np.stack([b0, np.full(n, m * 255), np.where(rim, 255, rgh * 254), np.full(n, team)], 1))
        cols['SK'].append(np.stack([b1, np.round(w * 255), np.round(np.clip(fl, 0, 1) * 255), np.full(n, p.sheen)], 1))
        idx.append(T + base); base += n
    P, N, UV, EX, SK = (np.concatenate(cols[k]) for k in ('P', 'N', 'UV', 'EXT', 'SK'))
    I = np.concatenate(idx)
    P, N = to_three(P * SCALE), to_three(N)
    ext = float(np.abs(P).max())
    q16 = np.round(P / ext * 32767).astype(np.int16)
    qn = np.clip(np.round(N * 127), -127, 127).astype(np.int8)
    quv = np.clip(np.round(UV * 65535), 0, 65535).astype(np.uint16)
    EX, SK = EX.astype(np.uint8), SK.astype(np.uint8)
    key = np.concatenate([q16, qn, quv, EX, SK], 1).astype(np.int32)
    _, first, inv = np.unique(key, axis=0, return_index=True, return_inverse=True)
    I = inv.ravel()[I]
    # köşe rengi: birlik biçimiyle uyum ve dokusuz yedek
    col = np.full((len(first), 3), 200, np.uint8)
    if base_img is not None:
        x = np.clip((UV[first, 0] * SIZE).astype(int), 0, SIZE - 1); y = np.clip((UV[first, 1] * SIZE).astype(int), 0, SIZE - 1)
        col = base_img[y, x]
    pre = f'{NAME}.{level}.'
    for k, a in (('pos', q16[first]), ('nrm', qn[first]), ('col', col), ('ext', EX[first]), ('uv', quv[first]), ('skin', SK[first])):
        pk.put(pre + k, a)
    pk.put(pre + 'idx', I.astype(np.uint16 if len(first) < 65536 else np.uint32))
    print(f'[fp] {level}: {len(I)} üçgen, {len(first)} köşe, {len(parts)} parça')
    return {'ext': ext, 'verts': int(len(first)), 'tris': int(len(I))}


MR = {'steel': (1, .25), 'steel2': (1, .3), 'blade': (1, .2), 'trim': (1, .3), 'mail': (1, .5), 'cloth': (0, .85), 'border': (.5, .5), 'leather': (0, .55), 'leather2': (0, .6),
      'glove': (0, .65), 'coat': (0, .5), 'mane': (0, .5), 'earin': (0, .8), 'shaft': (0, .5), 'heraldry': (0, .4), 'shback': (0, .7), 'pennon': (0, .8), 'gem': (0, .08)}


# ================================================================ paket
class Pack:
    def __init__(self):
        self.meta, self.arr, self.blob = {}, {}, bytearray()

    def put(self, name, a):
        a = np.ascontiguousarray(a)
        while len(self.blob) % 4:
            self.blob.append(0)
        code = {'float32': 'f4', 'uint32': 'u4', 'uint16': 'u2', 'int16': 'i2', 'uint8': 'u1', 'int8': 'i1'}[a.dtype.name]
        self.arr[name] = [code, len(self.blob), int(a.size)]
        self.blob += a.tobytes()

    def save(self, path):
        j = json.dumps({**self.meta, 'arrays': self.arr}, separators=(',', ':')).encode()
        j += b' ' * (-(8 + len(j)) % 4)
        with open(path, 'wb') as fh:
            fh.write(b'KFP1' + struct.pack('<I', len(j)) + j + bytes(self.blob))
        print(f'[fp] {os.path.basename(path)}: {os.path.getsize(path) / 1e6:.2f} MB')

    @staticmethod
    def load(path):
        b = open(path, 'rb').read()
        n = struct.unpack('<I', b[4:8])[0]
        m = json.loads(b[8:8 + n])
        pk = Pack()
        T = {'f4': np.float32, 'u4': np.uint32, 'u2': np.uint16, 'i2': np.int16, 'u1': np.uint8, 'i1': np.int8}
        for k, (c, at, cnt) in m.pop('arrays').items():
            pk.put(k, np.frombuffer(b, T[c], cnt, 8 + n + at))
        pk.meta = m
        return pk


# ================================================================ doku pişirme (Blender)
def bake(parts, rects):
    import bpy, importlib.util
    spec = importlib.util.spec_from_file_location('cm', os.path.join(ROOT, 'art', 'commander', 'commander_model.py'))
    cm = importlib.util.module_from_spec(spec); spec.loader.exec_module(cm)
    sc = bpy.context.scene
    for o in list(bpy.data.objects):
        bpy.data.objects.remove(o, do_unlink=True)
    sc.render.engine = 'CYCLES'
    prefs = bpy.context.preferences.addons['cycles'].preferences
    for dev in ('OPTIX', 'CUDA'):
        try:
            prefs.compute_device_type = dev
            prefs.get_devices()
            if any(d.type == dev for d in prefs.devices):
                for d in prefs.devices: d.use = d.type == dev
                sc.cycles.device = 'GPU'
                break
        except Exception as e:
            print('GPU', dev, e)

    # ---- malzemeler
    P = cm.VARS['A_blue']
    cm.MATS.clear()
    NB, mix = cm.NB, None

    def attr(b, name):
        n = b.n('ShaderNodeAttribute'); n.attribute_name = name
        return n.outputs['Vector']

    def sep(b, v):
        n = b.n('ShaderNodeSeparateXYZ'); b.L(v, n.inputs[0])
        return n.outputs

    def scaled(b, v, s):
        n = b.n('ShaderNodeMapping'); n.inputs['Scale'].default_value = s; b.L(v, n.inputs['Vector'])
        return n.outputs['Vector']

    def plate(key, base, rough, polish=0.0):
        """Dövme çelik: çekiç izleri, ince çizikler, kenarda parlak aşınma, oyuklarda kir"""
        b = NB(key); v = b.vec()
        ham, blot, grime = b.noise(v, 70, 3, 0.5), b.noise(v, 9, 5, 0.65), b.noise(v, 26, 6, 0.7)
        s1 = b.voronoi(b.noise(v, 14, 2, 0.5, out='Color'), 11, 'DISTANCE_TO_EDGE', 'Distance')
        s2 = b.voronoi(b.noise(b.vec((1, 1, 1), loc=(3.1, 1.7, 0.4)), 22, 2, 0.5, out='Color'), 9, 'DISTANCE_TO_EDGE', 'Distance')
        scr = b.math('MAXIMUM', b.mr(s1, 0.0, 0.010, 1.0, 0.0), b.mr(s2, 0.0, 0.007, 0.8, 0.0))
        scr = b.math('MULTIPLY', scr, b.mr(b.noise(v, 17, 3, 0.6), 0.40, 0.55))
        splash = b.math('MULTIPLY', b.mr(b.noise(b.vec((1, 1, 1), loc=(5.3, 0.2, 1.9)), 38, 6, 0.72), 0.50, 0.60), b.mr(b.noise(v, 9, 3, 0.6), 0.38, 0.56))      # kurumuş çamur ve pas
        geo = b.n('ShaderNodeNewGeometry')
        edge = b.mr(geo.outputs['Pointiness'], 0.52, 0.60)
        dirt = b.math('MULTIPLY', b.mr(b.ao((1, 1, 1), 0.022), 0.25, 0.95, 1.0, 0.0), b.mr(grime, 0.25, 0.65, 0.35, 1.0))
        col = b.mix(b.mr(blot, 0.3, 0.7), tuple(x * 0.80 for x in base), tuple(min(1, x * 1.04) for x in base))
        col = b.mix(b.math('MULTIPLY', scr, 0.55), col, (0.86, 0.86, 0.87))
        col = b.mix(b.math('MULTIPLY', edge, 0.5), col, (0.86, 0.86, 0.86))
        col = b.mix(b.math('MULTIPLY', dirt, 0.75), col, (0.058, 0.045, 0.034))
        col = b.mix(b.math('MULTIPLY', splash, 0.62), col, (0.085, 0.052, 0.030))
        dirt = b.math('MAXIMUM', dirt, b.math('MULTIPLY', splash, 0.8))
        b.set('Base Color', col)
        b.set('Metallic', b.mr(dirt, 0.2, 1.0, 1.0, 0.55))
        r = b.math('ADD', b.mr(blot, 0.3, 0.75, rough - 0.05, rough + 0.12), b.math('MULTIPLY', dirt, 0.35))
        b.set('Roughness', b.math('SUBTRACT', r, b.math('MULTIPLY', edge, 0.08), clamp=True))
        h = b.math('SUBTRACT', b.math('MULTIPLY', ham, 1.0 - polish), b.math('MULTIPLY', scr, 0.35))
        b.set('Normal', b.bump(h, 0.22, 0.0035, b.bevel(0.0016)))
        return b.done(key)
    plate('steel', (0.385, 0.38, 0.375), 0.38)
    plate('steel2', (0.30, 0.295, 0.29), 0.42)
    plate('blade', (0.80, 0.80, 0.81), 0.19, 0.7)
    cm.m_etched('trim', (0.52, 0.335, 0.140), P['trim_dark'])

    def cloth():
        """Takım renkli yün: dokuma, uzun dikiş sıraları, toz ve etekte çamur (desen metre ölçüsünde, bütün parçalarda aynı boy)"""
        b = NB('cloth'); m = sep(b, attr(b, 'muv')); K = 1 / 0.062
        dx = b.math('ABSOLUTE', b.math('SUBTRACT', b.math('FRACT', b.math('MULTIPLY', m['X'], K)), 0.5))              # 0.5 = dikiş çizgisi
        seam = b.math('MULTIPLY', b.mr(dx, 0.462, 0.488), b.mr(b.math('SINE', b.math('MULTIPLY', m['Y'], 900)), -0.2, 0.3))
        weave = b.math('MULTIPLY', b.math('SINE', b.math('MULTIPLY', m['X'], 2600)), b.math('SINE', b.math('MULTIPLY', m['Y'], 2600)))
        fold, nap, toz = b.noise(b.vec(), 9, 4, 0.6), b.noise(b.vec(), 240, 3, 0.6), b.mr(b.noise(b.vec(), 16, 6, 0.72), 0.48, 0.70)
        base = P['cloth']
        col = b.mix(b.mr(fold, 0.3, 0.7), tuple(x * 0.62 for x in base), tuple(min(1, x * 1.05) for x in base))
        col = b.mix(b.math('MULTIPLY', b.mr(nap, 0.35, 0.7), 0.30), col, tuple(min(1, x * 1.45) for x in base))
        col = b.mix(b.math('MULTIPLY', seam, 0.60), col, tuple(x * 0.30 for x in base))
        col = b.mix(b.math('MULTIPLY', toz, 0.42), col, (0.105, 0.080, 0.056))
        b.set('Base Color', b.mix(b.mr(b.ao((1, 1, 1), 0.04), 0.15, 1.0, 0.6, 0.0), col, tuple(x * 0.12 for x in base)))
        b.set('Metallic', 0.0)
        b.set('Roughness', b.mr(nap, 0.3, 0.7, 0.96, 0.86))
        puff = b.math('SQRT', b.math('SUBTRACT', 0.5, dx))
        b.set('Normal', b.bump(b.math('ADD', b.math('MULTIPLY', puff, 1.5), b.math('ADD', b.math('MULTIPLY', nap, 0.20), b.math('MULTIPLY', weave, 0.10))), 0.5, 0.0035))
        return b.done('cloth')
    cloth()
    cm.m_embroid('border', tuple(x * 0.62 for x in P['thread']), tuple(x * 0.5 for x in P['cloth']))

    def leather(key, base, seam=False):
        b = NB(key); v = b.vec()
        pore, crease = b.voronoi(v, 420, 'F1', 'Distance'), b.voronoi(b.noise(v, 30, 3, 0.6, out='Color'), 8, 'DISTANCE_TO_EDGE', 'Distance')
        n = b.noise(v, 22, 5, 0.65)
        cr = b.mr(crease, 0.0, 0.05, 1.0, 0.0)
        wear = b.mr(b.noise(v, 11, 5, 0.7), 0.55, 0.72)
        col = b.mix(b.mr(n, 0.3, 0.7), tuple(x * 0.62 for x in base), tuple(min(1, x * 1.15) for x in base))
        col = b.mix(b.math('MULTIPLY', wear, 0.5), col, tuple(min(1, x * 2.1 + 0.02) for x in base))
        col = b.mix(b.math('MULTIPLY', cr, 0.35), col, (0.008, 0.005, 0.003))
        aof = b.mr(b.ao((1, 1, 1), 0.02), 0.2, 1.0, 0.7, 0.0)
        b.set('Base Color', b.mix(aof, col, (0.006, 0.004, 0.003)))
        b.set('Metallic', 0.0)
        b.set('Roughness', b.mr(n, 0.3, 0.7, 0.46, 0.68))
        h = b.math('SUBTRACT', b.math('MULTIPLY', pore, 0.5), b.math('MULTIPLY', cr, 0.5))
        b.set('Normal', b.bump(h, 0.35, 0.0022))
        return b.done(key)
    leather('leather', (0.086, 0.040, 0.019))
    leather('leather2', (0.098, 0.046, 0.023))
    leather('glove', (0.052, 0.031, 0.020))

    # At kılı ve yele: teller yüzey boyunca (uv) akar
    def hair(key, base, tip, across, rough, tone=7, swap=False, root=1.0):
        """tone: ton lekelerinin sıklığı (tutamdan tutama fark); swap: teller u boyunca akar"""
        b = NB(key); uv = attr(b, 'puv')
        k1, k2 = ((2.2, 95, 1), (5.0, 260, 1)) if swap else ((across, 2.2, 1), (across * 2.7, 5.0, 1))
        s1 = b.noise(scaled(b, uv, k1), 1.0, 4, 0.6)
        s2 = b.noise(scaled(b, uv, k2), 1.0, 3, 0.6)
        big = b.noise(b.vec(), tone, 4, 0.6)
        f = b.math('ADD', b.math('MULTIPLY', s1, 0.6), b.math('MULTIPLY', s2, 0.4))
        col = b.mix(b.mr(f, 0.35, 0.66), tuple(x * 0.35 for x in base), base)
        col = b.mix(b.math('MULTIPLY', b.mr(big, 0.35, 0.7), 0.55), col, tip)
        if root < 1:                                  # tutamın dibi, üstündekilerin gölgesinde
            col = b.mix(b.mr(sep(b, uv)['Y'], 0.0, 0.45, 1 - root, 0.0), col, (0.004, 0.0025, 0.002))
        b.set('Base Color', b.mix(b.mr(b.ao((1, 1, 1), 0.035), 0.1, 1.0, 0.45 if key == 'mane' else 0.85, 0.0), col, (0.003, 0.002, 0.002)))
        b.set('Metallic', 0.0)
        if key == 'mane':                             # 1: tel var · 0: boşluk (gölgelendirici keser)
            U2 = sep(b, uv); kenar = b.math('ABSOLUTE', b.math('SUBTRACT', b.math('MULTIPLY', U2['X'], 2.0), 1.0))
            esik = b.math('MAXIMUM', b.mr(kenar, 0.35, 1.0, 0.0, 0.78), b.mr(U2['Y'], 0.45, 1.0, 0.0, 0.80))
            tel = b.noise(scaled(b, uv, (34, 1.1, 1)), 1.0, 2, 0.4)
            b.set('Metallic', b.mr(b.math('SUBTRACT', b.mr(tel, 0.25, 0.75), esik), -0.02, 0.05))
        b.set('Roughness', b.mr(f, 0.3, 0.7, rough + 0.14, rough))
        b.set('Normal', b.bump(f, 0.75, 0.004))
        return b.done(key)
    hair('mane', (0.036, 0.036, 0.037), (0.092, 0.092, 0.094), 30, 0.50, 9, root=0.45)
    hair('manebase', (0.022, 0.020, 0.019), (0.046, 0.043, 0.040), 6, 0.70, 14, True)
    hair('coat', (0.200, 0.194, 0.187), (0.400, 0.388, 0.372), 150, 0.55, 11)
    hair('earin', (0.165, 0.128, 0.112), (0.070, 0.058, 0.052), 40, 0.75)

    def shaft():
        """Dişbudak sap: damar + halka, takım renkli boya sarmalı (aşınmış) ve ince altın çizgi"""
        b = NB('shaft'); v = b.vec(); o = sep(b, v)
        g = b.noise(b.vec((420, 420, 7.0)), 1.0, 6, 0.65, 0.4)
        ringn = b.noise(b.vec((90, 90, 2.2)), 1.0, 4, 0.55, 0.8)
        f = b.math('ADD', b.math('MULTIPLY', g, 0.65), b.math('MULTIPLY', ringn, 0.35))
        wood = b.mix(b.mr(f, 0.25, 0.75), (0.080, 0.042, 0.020), (0.30, 0.185, 0.095))
        ang = b.math('DIVIDE', b.math('ARCTAN2', o['Y'], o['X']), 2 * PI)
        fr = b.math('FRACT', b.math('ADD', b.math('MULTIPLY', o['Z'], 3.4), ang))
        worn = b.math('MULTIPLY', b.noise(b.vec((60, 60, 7)), 1.0, 5, 0.7), 1.0)
        inz = b.math('MULTIPLY', b.math('GREATER_THAN', o['Z'], 0.27), b.math('LESS_THAN', o['Z'], 1.99))
        band = b.math('MULTIPLY', b.math('LESS_THAN', fr, 0.42), inz)
        paint = b.math('MULTIPLY', band, b.mr(worn, 0.56, 0.58, 1.0, 0.0))
        gold = b.math('MULTIPLY', inz, b.math('MAXIMUM', b.mr(b.math('ABSOLUTE', b.math('SUBTRACT', fr, 0.42)), 0.012, 0.020, 1.0, 0.0), b.mr(b.math('ABSOLUTE', b.math('SUBTRACT', fr, 0.99)), 0.004, 0.012, 1.0, 0.0)))
        col = b.mix(paint, wood, (0.022, 0.066, 0.36))
        gold = b.math('MULTIPLY', gold, b.mr(worn, 0.56, 0.64, 1.0, 0.0))
        col = b.mix(gold, col, (0.40, 0.35, 0.27))
        b.set('Base Color', b.mix(b.mr(b.ao((1, 1, 1), 0.02), 0.2, 1.0, 0.6, 0.0), col, (0.01, 0.006, 0.003)))
        b.set('Metallic', 0.0)
        b.set('Roughness', b.math('ADD', b.mr(f, 0.3, 0.7, 0.62, 0.46), b.math('MULTIPLY', paint, -0.08)))
        b.set('Normal', b.bump(b.math('ADD', b.math('MULTIPLY', f, 0.35), b.math('MULTIPLY', paint, 0.5)), 0.35, 0.0010))
        return b.done('shaft')
    shaft()

    def heraldry():
        b = NB('heraldry'); v = b.vec(); o = sep(b, v)
        q = b.math('GREATER_THAN', b.math('MULTIPLY', o['X'], b.math('SUBTRACT', o['Y'], 0.018)), 0.0)
        line = b.math('MAXIMUM', b.mr(b.math('ABSOLUTE', o['X']), 0.0035, 0.0045, 1.0, 0.0), b.mr(b.math('ABSOLUTE', b.math('SUBTRACT', o['Y'], 0.018)), 0.0035, 0.0045, 1.0, 0.0))
        crack = b.mr(b.voronoi(v, 42, 'DISTANCE_TO_EDGE', 'Distance'), 0.0, 0.022, 1.0, 0.0)
        wear = b.mr(b.noise(v, 11, 6, 0.72), 0.60, 0.68)
        dents = b.mr(b.voronoi(b.noise(v, 9, 2, 0.5, out='Color'), 7, 'DISTANCE_TO_EDGE', 'Distance'), 0.0, 0.012, 1.0, 0.0)
        gild = b.mix(b.noise(v, 30, 4, 0.6), (0.62, 0.40, 0.12), (0.88, 0.60, 0.22))
        col = b.mix(q, (0.026, 0.074, 0.40), gild)
        col = b.mix(line, col, (0.04, 0.03, 0.015))
        col = b.mix(b.math('MULTIPLY', crack, 0.45), col, (0.02, 0.015, 0.01))
        col = b.mix(b.math('MAXIMUM', wear, b.math('MULTIPLY', dents, 0.7)), col, (0.42, 0.41, 0.40))
        b.set('Base Color', col)
        b.set('Metallic', b.math('MAXIMUM', b.math('MULTIPLY', q, 0.7), wear))
        b.set('Roughness', b.mr(crack, 0, 1, 0.38, 0.75))
        b.set('Normal', b.bump(b.math('ADD', b.math('MULTIPLY', crack, -0.6), b.math('ADD', b.math('MULTIPLY', dents, -1.0), b.math('MULTIPLY', line, -0.8))), 0.45, 0.002))
        return b.done('heraldry')
    heraldry()

    def shback():
        """Kalkanın içi: dikey ıhlamur kalaslar + aşınmış takım renkli kenar boyası"""
        b = NB('shback'); v = b.vec(); o = sep(b, v); uv = sep(b, attr(b, 'puv'))
        x = b.math('DIVIDE', b.math('ADD', o['X'], 0.5), 0.0765)
        idx, fr = b.math('FLOOR', x), b.math('FRACT', x)
        off = b.n('ShaderNodeCombineXYZ'); b.L(b.math('MULTIPLY', o['X'], 210), off.inputs[0]); b.L(b.math('ADD', b.math('MULTIPLY', o['Y'], 5.0), b.math('MULTIPLY', idx, 7.3)), off.inputs[1]); b.L(idx, off.inputs[2])
        g = b.noise(off.outputs[0], 1.0, 6, 0.62, 0.8)
        knot = b.noise(scaled(b, off.outputs[0], (0.16, 0.35, 1)), 1.0, 4, 0.55, 1.5)
        f = b.math('ADD', b.math('MULTIPLY', g, 0.6), b.math('MULTIPLY', knot, 0.4))
        wood = b.mix(b.mr(f, 0.30, 0.70), (0.085, 0.048, 0.025), (0.265, 0.165, 0.088))
        tone = b.math('FRACT', b.math('MULTIPLY', idx, 0.37))
        wood = b.mix(b.math('MULTIPLY', tone, 0.35), wood, (0.09, 0.045, 0.022))
        gap = b.mr(b.math('ABSOLUTE', b.math('SUBTRACT', fr, 0.5)), 0.478, 0.492)
        eu = b.math('ABSOLUTE', b.math('SUBTRACT', b.math('MULTIPLY', uv['X'], 2.0), 1.0))
        ed = b.math('MAXIMUM', eu, b.math('MAXIMUM', b.mr(uv['Y'], 0.16, 0.0), b.mr(uv['Y'], 0.72, 1.0)))
        worn = b.noise(v, 34, 6, 0.75)
        paint = b.math('MULTIPLY', b.mr(ed, 0.800, 0.812), b.mr(worn, 0.55, 0.565, 1.0, 0.0))
        gold = b.mr(b.math('ABSOLUTE', b.math('SUBTRACT', ed, 0.792)), 0.004, 0.010, 1.0, 0.0)
        gold = b.math('MULTIPLY', gold, b.mr(worn, 0.62, 0.70, 1.0, 0.0))
        col = b.mix(paint, wood, (0.024, 0.068, 0.37))
        col = b.mix(gold, col, (0.46, 0.30, 0.125))
        col = b.mix(gap, col, (0.008, 0.005, 0.003))
        b.set('Base Color', b.mix(b.mr(b.ao((1, 1, 1), 0.05), 0.15, 1.0, 0.8, 0.0), col, (0.008, 0.005, 0.003)))
        b.set('Metallic', b.math('MULTIPLY', gold, 0.8))
        b.set('Roughness', b.math('SUBTRACT', b.mr(f, 0.3, 0.7, 0.80, 0.62), b.math('MULTIPLY', paint, 0.14)))
        b.set('Normal', b.bump(b.math('ADD', b.math('MULTIPLY', gap, -1.6), b.math('ADD', b.math('MULTIPLY', f, 0.18), b.math('MULTIPLY', paint, 0.35))), 0.5, 0.0020))
        return b.done('shback')
    shback()

    def pennon():
        b = NB('pennon'); uv = sep(b, attr(b, 'puv'))
        mid = b.math('ABSOLUTE', b.math('SUBTRACT', uv['Y'], 0.5))
        gold = b.math('MAXIMUM', b.mr(b.math('ABSOLUTE', b.math('SUBTRACT', mid, 0.16)), 0.018, 0.026, 1.0, 0.0), b.mr(mid, 0.455, 0.465))
        hoist = b.math('LESS_THAN', uv['X'], 0.035)
        cx, cy = b.math('SUBTRACT', uv['X'], 0.26), b.math('MULTIPLY', b.math('SUBTRACT', uv['Y'], 0.5), 0.45)
        d = b.math('SQRT', b.math('ADD', b.math('MULTIPLY', cx, cx), b.math('MULTIPLY', cy, cy)))
        a = b.math('ARCTAN2', cy, cx)
        star = b.math('LESS_THAN', d, b.math('ADD', 0.036, b.math('MULTIPLY', b.math('ABSOLUTE', b.math('SINE', b.math('MULTIPLY', a, 4.0))), 0.026)))
        fold = b.noise(b.vec(), 14, 4, 0.6)
        col = b.mix(b.mr(fold, 0.3, 0.7), (0.018, 0.055, 0.29), (0.028, 0.080, 0.42))
        pat = b.math('MAXIMUM', b.math('MAXIMUM', gold, star), hoist)
        col = b.mix(pat, col, (0.46, 0.30, 0.125))
        weave = b.wave(scaled(b, attr(b, 'puv'), (260, 260, 1)), 1.0, 'BANDS', 0, 0, 'X')
        b.set('Base Color', col); b.set('Metallic', b.math('MULTIPLY', pat, 0.35))
        b.set('Roughness', b.mr(pat, 0, 1, 0.80, 0.48))
        b.set('Normal', b.bump(b.math('ADD', b.math('MULTIPLY', weave, 0.3), pat), 0.35, 0.0012))
        return b.done('pennon')
    pennon()

    def mail():
        b = NB('mail'); uv = sep(b, attr(b, 'puv'))
        x, y = b.math('MULTIPLY', uv['X'], 44 * 2 * PI), b.math('MULTIPLY', uv['Y'], 24 * 2 * PI)
        r = b.math('MULTIPLY', b.math('SINE', b.math('ADD', x, b.math('MULTIPLY', b.math('SINE', y), 1.2))), b.math('COSINE', y))
        m = b.mr(b.math('ABSOLUTE', r), 0.05, 0.75)
        b.set('Base Color', b.mix(m, (0.012, 0.011, 0.011), (0.46, 0.455, 0.45)))
        b.set('Metallic', b.mr(m, 0, 1, 0.5, 1.0)); b.set('Roughness', b.mr(m, 0, 1, 0.8, 0.36))
        b.set('Normal', b.bump(m, 0.9, 0.0025))
        return b.done('mail')
    mail()
    cm.m_simple('gem', (0.030, 0.085, 0.46), 0.07)

    # Nesne uzayı koordinatı birleşik ağda köşe özniteliğinden okunur
    for m in cm.MATS.values():
        nt = m.node_tree
        for n in [n for n in nt.nodes if n.bl_idname == 'ShaderNodeTexCoord']:
            at = nt.nodes.new('ShaderNodeAttribute'); at.attribute_name = 'oco'
            for l in list(n.outputs['Object'].links):
                nt.links.new(at.outputs['Vector'], l.to_socket)

    # ---- tek ağ (kalınlıksız ön yüzler)
    mats = list(cm.MATS)
    Ps, Ns, UVs, Os, Us, Ms, Fs, Mi, base = [], [], [], [], [], [], [], [], 0
    for p in parts:
        solid, p.solid = p.solid, 0
        P_, N_, src, T, _ = expand(p)
        p.solid = solid
        Ps.append(P_); Ns.append(N_); UVs.append(atlas_uv(p, rects[p.name])[src]); Os.append(p.oco[src]); Us.append(p.uv[src]); Ms.append(p.uv[src] * p.size)
        Fs.append(T + base); Mi.append(np.full(len(T), mats.index(p.mat))); base += len(P_)
    Pa, Na, UVa, Oa, Ua, Mu, Fa, Ma = (np.concatenate(x) for x in (Ps, Ns, UVs, Os, Us, Ms, Fs, Mi))
    me = bpy.data.meshes.new('vm'); me.from_pydata(Pa.tolist(), [], Fa.tolist())
    for k in mats: me.materials.append(cm.MATS[k])
    me.polygons.foreach_set('material_index', Ma.astype(np.int32)); me.polygons.foreach_set('use_smooth', np.ones(len(Fa), bool))
    lv = np.empty(len(me.loops), np.int32); me.loops.foreach_get('vertex_index', lv)
    me.uv_layers.new(name='UVMap').data.foreach_set('uv', UVa[lv].astype(np.float32).ravel())
    for nm, a in (('oco', Oa), ('puv', np.c_[Ua, np.zeros(len(Ua))]), ('muv', np.c_[Mu, np.zeros(len(Mu))])):
        me.attributes.new(nm, 'FLOAT_VECTOR', 'POINT').data.foreach_set('vector', a.astype(np.float32).ravel())
    me.update()
    me.normals_split_custom_set_from_vertices(Na.tolist())
    ob = bpy.data.objects.new('vm', me); sc.collection.objects.link(ob)
    bpy.context.view_layer.objects.active = ob; ob.select_set(True)
    img = bpy.data.images.new('atlas', SIZE, SIZE, float_buffer=True); img.colorspace_settings.name = 'Non-Color'
    for m in cm.MATS.values():
        t = m.node_tree.nodes.new('ShaderNodeTexImage'); t.image = img; m.node_tree.nodes.active = t
    world = sc.world or bpy.data.worlds.new('w'); sc.world = world
    world.light_settings.distance = 0.12
    sc.render.bake.margin = 5; sc.render.bake.margin_type = 'EXTEND'

    def emit_socket(name):
        undo = []
        for m in cm.MATS.values():
            nt = m.node_tree
            bs = next(n for n in nt.nodes if n.bl_idname == 'ShaderNodeBsdfPrincipled')
            out = next(n for n in nt.nodes if n.bl_idname == 'ShaderNodeOutputMaterial')
            em, s = nt.nodes.new('ShaderNodeEmission'), bs.inputs[name]
            if s.links: nt.links.new(s.links[0].from_socket, em.inputs[0])
            else:
                d = s.default_value
                em.inputs[0].default_value = tuple(d) if hasattr(d, '__len__') else (d, d, d, 1)
            nt.links.new(em.outputs[0], out.inputs['Surface'])
            undo.append((nt, bs, out, em))
        return undo

    def run(kind, samples, sock=None):
        t = time.time()
        undo = emit_socket(sock) if sock else []
        sc.cycles.samples = samples
        for _ in range(3):                            # ilk pişirme sessizce siyah dönebiliyor
            bpy.context.view_layer.update()
            bpy.ops.object.bake(type=kind)
            a = np.empty(SIZE * SIZE * 4, np.float32); img.pixels.foreach_get(a)
            a = a.reshape(SIZE, SIZE, 4)[..., :3]
            if a.max() > 0: break
        else: raise RuntimeError(f'{sock or kind} pişirilemedi')
        for nt, bs, out, em in undo:
            nt.links.new(bs.outputs[0], out.inputs['Surface']); nt.nodes.remove(em)
        print(f'[fp] pişti {sock or kind} {time.time() - t:.1f}s')
        return a.copy()
    base = run('EMIT', 32, 'Base Color')
    metal = run('EMIT', 8, 'Metallic')
    rough = run('ROUGHNESS', 8)
    normal = run('NORMAL', 8)
    ao = run('AO', 96)
    srgb = np.where(base <= 0.0031308, base * 12.92, 1.055 * np.power(np.maximum(base, 1e-6), 1 / 2.4) - 0.055)
    orm = np.stack([ao[..., 0], rough[..., 0], metal[..., 0]], -1)

    def save(a, name, q, half=False):
        a = np.clip(a, 0, 1)
        if half: a = a.reshape(SIZE // 2, 2, SIZE // 2, 2, 3).mean((1, 3))
        h, w = a.shape[:2]
        im = bpy.data.images.new(name, w, h); im.colorspace_settings.name = 'Non-Color'
        im.pixels.foreach_set(np.concatenate([a, np.ones((h, w, 1))], -1).astype(np.float32).ravel())
        sc.render.image_settings.file_format = 'WEBP'; sc.render.image_settings.quality = q
        path = os.path.join(OUT, name)
        im.file_format = 'WEBP'; im.save(filepath=path, quality=q)
        print(f'[fp] {name}: {os.path.getsize(path) / 1e6:.2f} MB')
    save(srgb, f'{NAME}_base.webp', 90)
    save(normal, f'{NAME}_nrm.webp', 93)
    save(orm, f'{NAME}_orm.webp', 88, half=SIZE > 1024)
    return np.clip(np.round(srgb * 255), 0, 255).astype(np.uint8)


# ================================================================ hareketler
# Bir poz = isimli değerler (metre, derece). Kollar uçtan yazılır: sağda tutuş noktası G + mızrak yönü (az sağa +, el yukarı +),
# solda bilek W + ön kol yönü + kalkan yatıklığı; omuz-dirsek ters kinematikle çözülür.
IDLE = dict(
    gx=0.350, gy=0.53, gz=-0.262, az=4, el=44, sl=0,                # sağ
    wx=-0.215, wy=0.51, wz=-0.365, faz=28, fel=3, fro=-26,          # sol
    bx=0, by=0, bz=0, bp=0, byaw=0, br=0,                           # iki kol birlikte (göz çevresinde): konum, yunuslama, sapma, yalpa
    nk=0, nkz=0, nr=0, hd=0, hdz=0, eL=0, eR=0, rz=0, rp=0, rr=0,   # at: boyun kaldır/dön/yatır, baş, kulaklar, gövde yükselme/yunuslama/yalpa
    eb=0, gw=0,                                                     # yetenek: sağ dirsek omuz hizasına kalkar (0..1), avuç sapa döner (0..1)
    tw=0, ts=-0.27, le=0,                                           # iki el: sol yumruk sapı kavrar (0..1), sağ ele uzaklığı (m, - dip yanı), sol dirsek dışa kalkar
    sf=0, sx=-0.40, sy=0.36, sz=-0.50, saz=14, sel=-16, sro=-20)    # kalkan kayışından eyere asılır (0..1) ve orada durduğu yer
COUCH = dict(gx=0.275, gy=0.43, gz=-0.215, az=-0.5, el=3.0)
BLOCK = dict(wx=0.010, wy=0.455, wz=-0.330, faz=74, fel=10, fro=-8, gx=0.345, gy=0.36, gz=-0.225, az=9, el=17)


def pchip(t, y, x):
    """Anahtarlar arasında taşmasız yumuşak eğri (Fritsch-Carlson); taşma istenirse anahtar olarak yazılır"""
    t, y = np.asarray(t, float), np.asarray(y, float)
    h, d = np.diff(t), np.diff(y) / np.diff(t)
    m = np.zeros(len(t))
    for i in range(1, len(t) - 1):
        if d[i - 1] * d[i] > 0:
            w1, w2 = 2 * h[i] + h[i - 1], h[i] + 2 * h[i - 1]
            m[i] = (w1 + w2) / (w1 / d[i - 1] + w2 / d[i])
    i = min(len(h) - 1, max(0, np.searchsorted(t, x, 'right') - 1))
    s = min(1, max(0, (x - t[i]) / h[i]))
    return ((2 * s ** 3 - 3 * s * s + 1) * y[i] + (s ** 3 - 2 * s * s + s) * h[i] * m[i]
            + (-2 * s ** 3 + 3 * s * s) * y[i + 1] + (s ** 3 - s * s) * h[i] * m[i + 1])


def keyed(keys, drag=None):
    """keys: [(t, {değer…})]; yazılmayan değer o anahtarda eğrinin üstünden geçer. drag: gecikmeli izleyen değerler {ad: süre}"""
    names = {k for _, d in keys for k in d}
    cur = {}
    for k in names:
        pts = [(t, d[k]) for t, d in keys if k in d]
        if pts[0][0] > 0: pts.insert(0, (0, IDLE[k]))
        if pts[-1][0] < 1: pts.append((1, pts[-1][1]))
        cur[k] = tuple(zip(*pts))
    return lambda u: {**IDLE, **{k: pchip(*c, min(1, max(0, u - (drag or {}).get(k, 0) * (4 * u * (1 - u))))) for k, c in cur.items()}}


S = lambda x: math.sin(2 * PI * x)
C = lambda x: math.cos(2 * PI * x)


def add(p, **d):
    p = dict(p)
    for k, v in d.items(): p[k] = p[k] + v
    return p


def c_idle(u):                                        # nefes, atın ağırlık aktarması, kulak oynatma
    twitch = max(0, 1 - abs(u - 0.62) / 0.055) + max(0, 1 - abs(u - 0.74) / 0.04) * 0.7
    return add(IDLE, gz=0.0045 * S(u), gy=0.002 * S(u + .1), el=0.9 * S(u - .08), az=0.5 * S(u - .2),
               wz=0.004 * S(u - .05), fel=0.7 * S(u - .1), fro=0.8 * S(u - .15),
               nk=1.6 * S(u + .2), nkz=2.2 * S(u - .1), hd=-1.5 * S(u + .1), hdz=2.5 * S(u - .2), rz=0.004 * S(u), rr=0.5 * S(u - .1),
               eL=8 * twitch, eR=10 * max(0, S(u * 1 + .5)) ** 4)


def c_walk(u):                                        # 4 vuruşlu adım: baş adımda iki kez iner, gövde yana salınır
    v = 2 * u
    return add(IDLE, el=-1 + 1.5 * S(v - .12), az=0.9 * S(u - .1), gz=0.008 * S(v), gx=0.005 * S(u), sl=0,
               wz=0.007 * S(v - .06), wx=0.004 * S(u - .05), fel=1.6 * S(v - .14), fro=1.4 * S(u - .1),
               nk=-2 + 3.6 * S(v + .15), hd=2.2 * S(v - .02), nkz=1.1 * S(u), rz=0.013 * S(v), rp=0.9 * S(v + .2), rr=1.3 * S(u), eL=3 * S(v), eR=3 * S(v + .1))


def c_gallop(u):                                      # dörtnal: mızrak koltuk altında öne yatık, boyun uzayıp toplanır
    p = {**IDLE, **COUCH}
    return add(p, gz=0.013 * S(u - .05), gy=0.010 * S(u + .2), el=1.5 * S(u - .16), az=0.6 * S(u - .3), br=0.8 * S(u), bz=0.004 * S(u),
               wz=0.014 * S(u - .08) + 0.012, wy=0.020 * S(u + .15) + 0.02, fel=3.0 * S(u - .16), fro=2.0 * S(u - .2),
               nk=-7 + 6.5 * S(u + .22), hd=5 - 5.0 * S(u + .14), rz=0.026 * S(u), rp=2.6 * S(u + .25), eL=-26 + 5 * S(u), eR=-26 + 5 * S(u + .06), nkz=0.6 * S(u))


G_ = lambda x, y, z, az, el: dict(gx=x, gy=y, gz=z, az=az, el=el)
B_ = lambda **k: k
END = {k: IDLE[k] for k in IDLE}

CLIPS = {
    # ad: (kare, süre sn, döngü, vuruş anı 0..1, poz işlevi)
    'idle': (48, 4.0, True, None, c_idle),
    'walk': (32, 1.05, True, None, c_walk),
    'gallop': (32, 0.52, True, None, c_gallop),
    # Dürtme: ucu hedefe indir, omuzdan geri çek, bütün gövdeyle uzat, hafif taş, geri topla
    'thrust': (44, 0.66, False, 0.42, keyed([
        (0.00, END),
        (0.15, {**G_(0.315, 0.36, -0.185, -3, 9), **B_(byaw=-2, by=-0.01, br=0.6)}),
        (0.29, {**G_(0.320, 0.225, -0.165, -4.6, 1.8), **B_(byaw=-4.5, by=-0.030, bz=-0.004, br=1.4, nk=2, rp=0.6, wy=0.47, wz=-0.30)}),
        (0.34, {**G_(0.300, 0.250, -0.162, -4.6, 1.6), **B_(byaw=-3.5, by=-0.026)}),
        (0.42, {**G_(0.165, 0.665, -0.135, -3.3, 2.2), **B_(byaw=2.5, by=0.045, bz=-0.006, bp=-0.8, br=-1.6, nk=-3, rp=-1.0, eL=-14, eR=-14, wy=0.53, wz=-0.335)}),
        (0.49, {**G_(0.150, 0.690, -0.132, -3.0, 2.4), **B_(byaw=3.2, by=0.052, br=-1.9)}),
        (0.60, {**G_(0.185, 0.610, -0.150, -3.6, 3.2), **B_(byaw=2.0, by=0.030, br=-1.0)}),
        (0.78, {**G_(0.300, 0.440, -0.225, 1.5, 17), **B_(byaw=0.2, by=0.0, br=0.2, nk=0, rp=0, eL=0, eR=0)}),
        (1.00, END)], drag=dict(el=0.03, az=0.02))),
    # Soldan sağa savuruş: ucu sola yatır, belden aç, sağda yavaşlat
    'sweepR': (44, 0.70, False, 0.42, keyed([
        (0.00, END),
        (0.16, {**G_(0.175, 0.42, -0.165, -24, 13), **B_(byaw=-4, br=1.0)}),
        (0.29, {**G_(0.060, 0.385, -0.165, -56, 8), **B_(byaw=-9, br=2.2, by=-0.01, wx=-0.215, wz=-0.350, faz=18, nkz=-3)}),
        (0.33, {**G_(0.070, 0.400, -0.165, -54, 6), **B_(byaw=-8)}),
        (0.42, {**G_(0.225, 0.570, -0.170, -4, 1.5), **B_(byaw=3, br=-1.0, by=0.02)}),
        (0.52, {**G_(0.395, 0.470, -0.185, 44, 3), **B_(byaw=9, br=-2.6, wx=-0.150, wz=-0.300, nkz=2.5)}),
        (0.60, {**G_(0.420, 0.420, -0.195, 56, 7), **B_(byaw=9.5, br=-2.4)}),
        (0.78, {**G_(0.385, 0.470, -0.225, 34, 24), **B_(byaw=3, br=-0.6, by=0.0, wx=-0.165, wz=-0.315, faz=30, nkz=0)}),
        (1.00, END)], drag=dict(az=0.035, el=0.02))),
    # Sağdan sola geniş savuruş: üçüncü vuruş; üzengide yükselip bütün ağırlıkla
    'sweepWide': (52, 0.92, False, 0.45, keyed([
        (0.00, END),
        (0.17, {**G_(0.410, 0.400, -0.120, 42, 26), **B_(byaw=5, bz=0.010, br=-1.5)}),
        (0.31, {**G_(0.430, 0.330, -0.070, 72, 20), **B_(byaw=11, bz=0.018, br=-3.0, nk=3, nkz=3, rp=1.0, wx=-0.120, wy=0.52, wz=-0.290)}),
        (0.36, {**G_(0.428, 0.340, -0.075, 71, 17), **B_(byaw=10, bz=0.014)}),
        (0.45, {**G_(0.250, 0.600, -0.150, 3, 3.0), **B_(byaw=-1, bz=-0.012, by=0.035, br=1.0, nk=-3, rp=-1.2, eL=-16, eR=-16)}),
        (0.55, {**G_(0.045, 0.480, -0.185, -56, -2), **B_(byaw=-11, br=3.4, by=0.03, nkz=-3.5, wx=-0.235, wz=-0.350, faz=16)}),
        (0.64, {**G_(-0.005, 0.420, -0.185, -74, 1), **B_(byaw=-13, br=3.2)}),
        (0.82, {**G_(0.200, 0.440, -0.200, -24, 27), **B_(byaw=-4, br=0.8, by=0.0, bz=0.0, nk=0, nkz=0, rp=0, eL=0, eR=0, wx=-0.180, wz=-0.320, faz=28)}),
        (1.00, END)], drag=dict(az=0.035, el=0.02))),
    # Ağır saldırı: uzun geri çekiş ve bekleyiş, at atılırken tam uzanış, saplanıp kalma, söküp alma
    'heavy': (60, 1.20, False, 0.48, keyed([
        (0.00, END),
        (0.14, {**G_(0.330, 0.330, -0.165, -3, 6), **B_(byaw=-3, by=-0.02)}),
        (0.32, {**G_(0.345, 0.135, -0.120, -5.2, -0.6), **B_(byaw=-8, by=-0.060, bz=0.014, bp=1.2, br=2.4, nk=7, hd=-5, rp=2.6, rz=0.012, eL=-22, eR=-22, wx=-0.110, wy=0.50, wz=-0.300, faz=44)}),
        (0.40, {**G_(0.350, 0.115, -0.118, -5.4, -0.8), **B_(byaw=-9, by=-0.066, bz=0.016, br=2.7, nk=8)}),
        (0.48, {**G_(0.125, 0.720, -0.118, -2.6, 2.0), **B_(byaw=5, by=0.095, bz=-0.012, bp=-1.6, br=-2.8, nk=-8, hd=5, rp=-2.4, rz=-0.012, wx=-0.215, wy=0.47, wz=-0.350, faz=18)}),
        (0.54, {**G_(0.110, 0.745, -0.114, -2.3, 2.3), **B_(byaw=6, by=0.105, br=-3.2)}),
        (0.64, {**G_(0.125, 0.715, -0.122, -2.6, 1.6), **B_(byaw=5, by=0.090, br=-2.4, nk=-5)}),
        (0.74, {**G_(0.250, 0.450, -0.165, -3.0, 6), **B_(byaw=-1, by=0.010, br=0.8, bz=0.0)}),
        (0.86, {**G_(0.325, 0.460, -0.225, 4, 24), **B_(byaw=0, by=0.0, br=0.2, bp=0, nk=0, hd=0, rp=0, rz=0, eL=0, eR=0, wx=-0.165, wy=0.50, wz=-0.315, faz=30)}),
        (1.00, END)], drag=dict(el=0.02))),
    'blockIn': (24, 0.20, False, None, keyed([
        (0.00, END), (0.30, dict(wx=-0.120, wy=0.445, wz=-0.330, faz=48, fel=2, fro=-22)),
        (0.78, {**BLOCK, 'wy': 0.485, 'wz': -0.318, 'fel': 13, 'bz': -0.006, 'nk': 1.5}), (1.00, BLOCK)])),
    'blockHold': (32, 2.6, True, None, lambda u: add({**IDLE, **BLOCK}, wz=0.0035 * S(u), fel=0.7 * S(u - .1), fro=0.8 * S(u - .2), gz=0.003 * S(u - .1), el=0.7 * S(u - .2), nk=1.2 * S(u), hdz=1.5 * S(u - .1), eL=-12, eR=-12)),
    # Kalkana darbe: kalkan göğse vurur, sekerek yerine oturur
    'blockHit': (28, 0.42, False, 0.12, keyed([
        (0.00, BLOCK),
        (0.12, {**BLOCK, 'wy': 0.370, 'wz': -0.355, 'wx': -0.010, 'faz': 66, 'fel': 1, 'fro': 4, 'by': -0.030, 'bz': -0.012, 'br': 2.6, 'bp': 1.2, 'gy': 0.32, 'el': 21, 'az': 13, 'nk': 4, 'eL': -28, 'eR': -28, 'rp': 1.0}),
        (0.34, {**BLOCK, 'wy': 0.480, 'wz': -0.320, 'faz': 77, 'fel': 13, 'fro': -11, 'by': 0.008, 'br': -0.8, 'bp': -0.3, 'bz': 0.002, 'el': 15, 'gy': 0.37}),
        (0.60, {**BLOCK, 'wy': 0.448, 'fel': 9, 'by': -0.002, 'br': 0.2, 'bp': 0, 'bz': 0, 'nk': 0, 'rp': 0}),
        (1.00, {**BLOCK, 'eL': -12, 'eR': -12})])),
    # Savuşturma: kalkanı dışa savurarak darbeyi yana atar, yüzü bir an görünür
    'parry': (32, 0.48, False, 0.22, keyed([
        (0.00, BLOCK),
        (0.09, {**BLOCK, 'wx': 0.060, 'wy': 0.410, 'wz': -0.338, 'faz': 84, 'byaw': 2, 'br': -1.2}),
        (0.24, {**BLOCK, 'wx': -0.135, 'wy': 0.590, 'wz': -0.205, 'faz': 36, 'fel': 19, 'fro': -30, 'byaw': -6, 'by': 0.035, 'br': 2.8, 'el': 14, 'gy': 0.31, 'nk': 2, 'nkz': -3}),
        (0.36, {**BLOCK, 'wx': -0.170, 'wy': 0.580, 'wz': -0.215, 'faz': 28, 'fel': 20, 'fro': -34, 'byaw': -7, 'by': 0.035, 'br': 2.9, 'el': 13, 'gy': 0.30}),
        (0.66, {**BLOCK, 'wx': -0.030, 'wy': 0.470, 'wz': -0.328, 'faz': 66, 'fel': 9, 'fro': -11, 'byaw': -1, 'by': 0.0, 'br': 0.3, 'nk': 0, 'nkz': 0}),
        (1.00, BLOCK)], drag=dict(fro=0.03))),
    'hurt': (28, 0.50, False, 0.14, keyed([
        (0.00, END),
        (0.15, dict(by=-0.050, bz=-0.022, bp=3.5, br=5.0, byaw=3, gx=0.355, gy=0.46, gz=-0.255, az=17, el=27, wx=-0.140, wy=0.44, wz=-0.300, faz=40, fro=-8, nk=9, hd=-8, hdz=7, nkz=3, rp=2.4, rr=1.6, eL=-34, eR=-34)),
        (0.42, dict(by=0.014, bz=0.006, bp=-1.0, br=-1.6, byaw=-1, el=37, az=7, nk=-3, hd=2, hdz=-3, rp=-0.6, wy=0.515, wz=-0.322)),
        (0.70, dict(by=-0.003, bz=0, bp=0.2, br=0.3, byaw=0, el=33.5, nk=0.5, hd=0, hdz=0.5, rp=0, rr=0, eL=-10, eR=-10)),
        (1.00, END)], drag=dict(el=0.03, az=0.03, hd=0.02))),
    # Nara: mızrak göğe kalkar, kalkan açılır, at şaha kalkar; tepede üç kez sarsılır
    'cry': (64, 1.60, False, 0.34, (lambda f: lambda u: (lambda p, k: add(p, gz=0.012 * k * S(u * 9), el=2.2 * k * S(u * 9 - .15), wz=0.007 * k * S(u * 9 - .1), bz=0.003 * k * S(u * 9)))(f(u), max(0, 1 - abs(u - 0.52) / 0.20)))(keyed([
        (0.00, END),
        (0.15, dict(gx=0.330, gy=0.44, gz=-0.300, az=8, el=24, bz=-0.022, bp=-1.6, nk=-7, hd=5, rp=-1.6, wz=-0.345, wy=0.47, eL=-20, eR=-20)),
        (0.34, dict(gx=0.330, gy=0.500, gz=-0.015, az=13, el=64, bz=0.022, bp=2.4, br=-1.6, nk=12, hd=-9, rp=5.0, rz=0.034, wx=-0.275, wy=0.52, wz=-0.240, faz=14, fel=17, fro=-42, eL=-30, eR=-30)),
        (0.42, dict(gz=0.005, el=67, nk=14, rp=5.6)),
        (0.66, dict(gx=0.330, gy=0.495, gz=-0.010, az=12, el=63, bz=0.016, bp=1.6, br=-1.0, nk=9, hd=-6, rp=3.6, rz=0.022, wx=-0.265, wz=-0.250, faz=16, fel=15, fro=-38)),
        (0.84, dict(gx=0.335, gy=0.51, gz=-0.250, az=9, el=30, bz=-0.008, bp=-0.4, br=0.2, nk=-3, hd=2, rp=-0.8, rz=-0.006, wx=-0.165, wy=0.495, wz=-0.330, faz=30, fel=3, fro=-22, eL=-6, eR=-6)),
        (1.00, END)], drag=dict(el=0.03, hd=0.02)))),
}


# ---------------------------------------------------------------- yetenek klipleri (docs/YETENEK_SOZLESMESI.md §7-8; adlar ability_contract.js)
# Vuruş anı (hit) sunucudaki hazırlık süresidir (wind). Anahtarlar SANİYE ile yazılır. EK alanları klibin başlığına gider:
#   apex: gerilmenin tepesi (onay gecikirse el burada bekler) · horn / sancak / nolance: eşyanın göründüğü (mızrağın olmadığı) aralık, hepsi 0..1
EK = {}
FPS = 84                                              # hızlı vuruş 60-70 ms: kare arası düz geçiş yayı yemesin


def skill(name, dur, hit, apex, keys, drag=None, shake=None, **ek):
    """shake(t, poz) → poz: anahtarların üstüne titreme / nefes"""
    f = keyed([(t / dur, d) for t, d in keys], drag)
    CLIPS[name] = (max(18, round(dur * FPS)) + 1, dur, False, round(hit / dur, 4), f if shake is None else lambda u: shake(u * dur, f(u)))
    EK[name] = {'apex': round(apex / dur, 4), **{k: [round(x / dur, 4) for x in v] for k, v in ek.items()}}


def env(t, a, b, c, d):                               # a..b yükselir, c..d söner
    ss_ = lambda x: (lambda k: k * k * (3 - 2 * k))(min(1, max(0, x)))
    return ss_((t - a) / (b - a)) * (1 - ss_((t - c) / (d - c)))


def salin(t, t0, a, f, d):
    """Darbeden sonra sönen salınım: t0'da başlar, f Hz, 1/d sn'de söner. Omuz, el ve uca ayrı t0 verilir: sarsıntı gövdeden uca doğru akar"""
    return a * math.exp(-d * (t - t0)) * S(f * (t - t0)) if t > t0 else 0.0


# Aslan Narası: çöküp mızrağı aşağı yayla, göğe fırlat, kalkanı aç; at şaha kalkıp başını savurur, göğüs üç kez kabarır, ön ayaklar iner
skill('roarRaise', 1.35, 0.20, 0.20, [
    (0.00, END),
    (0.050, B_(bz=-0.020, bp=-2.2, br=1.0, nk=-7, hd=6, rp=-2.6)),
    (0.090, {**G_(0.352, 0.405, -0.330, 13, 15), **B_(bz=-0.034, bp=-3.2, by=0.018, br=1.4, nk=-10, hd=9, rp=-3.6, rz=-0.02, wx=-0.150, wy=0.42, wz=-0.365, faz=40, fel=-3, eL=-24, eR=-24)}),
    (0.200, {**G_(0.322, 0.520, 0.004, 9, 70), **B_(bz=0.026, bp=3.2, by=-0.018, br=-2.6, eb=0.2, nk=6, hd=-8, rp=11, rz=0.030, wx=-0.310, wy=0.50, wz=-0.225, faz=8, fel=19, fro=-46, eL=-34, eR=-34)}),
    (0.250, {**G_(0.318, 0.520, 0.046, 9, 79), **B_(bz=0.036, bp=4.0, br=-3.2, nk=4, hd=-13, rp=16.5, rz=0.040, wx=-0.335, wz=-0.200, faz=3, fel=24, fro=-54)}),
    (0.340, {**G_(0.330, 0.505, -0.006, 12, 65), **B_(bz=0.018, bp=2.2, br=-1.4, nk=3, hd=-14, rp=18, rz=0.040, wx=-0.300, wz=-0.238, faz=10, fel=17, fro=-44)}),
    (0.620, {**G_(0.330, 0.500, 0.004, 12, 68), **B_(bz=0.018, bp=2.4, br=-1.6, nk=4, hd=-11, rp=15, wx=-0.305, wz=-0.232, faz=9, fro=-45)}),
    (0.800, {**G_(0.332, 0.500, -0.020, 12, 64), **B_(bz=0.014, bp=1.6, br=-1.0, eb=0.15, nk=5, hd=-7, rp=9, rz=0.020, wx=-0.280, wz=-0.255, faz=14, fro=-38, eL=-30, eR=-30)}),
    (0.960, {**G_(0.344, 0.480, -0.270, 11, 31), **B_(bz=-0.022, bp=-1.8, by=0.012, br=0.8, eb=0, nk=-9, hd=7, rp=-4.5, rz=-0.030, wx=-0.180, wy=0.47, wz=-0.372, faz=32, fel=0, fro=-22)}),
    (1.040, {**G_(0.348, 0.500, -0.292, 9, 32), **B_(bz=-0.016, bp=-1.2, nk=-7, hd=5, rp=-2.0, rz=-0.012)}),
    (1.170, {**G_(0.349, 0.532, -0.250, 3, 48), **B_(bz=0.004, bp=0.4, br=-0.2, by=0, nk=2, hd=-2, rp=0.6, rz=0, wx=-0.210, wy=0.51, wz=-0.352, eL=-6, eR=-6)}),
    (1.35, END)], drag=dict(el=0.02, hd=0.02),
    shake=lambda t, p: (lambda k, j: add(p, gz=0.020 * k * S(t * 5.4 + .1), el=3.4 * k * S(t * 5.4 - .05) + 0.6 * k * S(t * 15), gy=0.006 * k * S(t * 5.4), wz=0.013 * k * S(t * 5.4 - .02), fro=3 * k * S(t * 5.4 - .1),
                                                  bz=0.006 * k * S(t * 5.4 + .16), bp=0.7 * k * S(t * 5.4 + .16), hdz=9 * j * S(t * 3.3 - .3), nkz=5 * j * S(t * 3.3 - .2), rr=1.4 * j * S(t * 3.3 - .1), eL=5 * j * S(t * 6.6), eR=5 * j * S(t * 6.6 + .3)))(env(t, 0.28, 0.38, 0.62, 0.86), env(t, 0.22, 0.34, 0.66, 0.95)))

# Kalkan Duvarı: kalkan göğse çekilir (omuz geri), bütün gövdeyle öne çarpar, çarptığı yerde asılı kalır; seker, bir daha dayanır, ağırlığıyla iner
skill('shieldBash', 0.85, 0.15, 0.085, [
    (0.00, END),
    (0.050, B_(byaw=-6, by=-0.028, br=2.0, bp=1.2)),
    (0.085, {**G_(0.352, 0.465, -0.232, 8, 34), **B_(wx=-0.180, wy=0.270, wz=-0.255, faz=50, fel=9, fro=-18, byaw=-8.5, by=-0.044, bp=2.0, br=3.0, nk=6, hd=-6, rp=2.6, eL=-18, eR=-18)}),
    (0.150, {**G_(0.362, 0.315, -0.250, 15, 17), **B_(wx=0.050, wy=0.505, wz=-0.158, faz=84, fel=12, fro=-3, byaw=6.5, by=0.064, bz=-0.012, bp=-2.2, br=-3.2, nk=-6, hd=6, rp=-3.8, rz=-0.012, eL=-32, eR=-32)}),
    (0.188, {**G_(0.363, 0.300, -0.254, 16, 14), **B_(wx=0.058, wy=0.520, wz=-0.150, faz=85, fel=13, byaw=7.4, by=0.074, br=-3.6, nk=-9)}),
    (0.255, {**G_(0.356, 0.345, -0.240, 13, 20), **B_(wx=0.020, wy=0.420, wz=-0.232, faz=78, fel=4, fro=-6, byaw=0.5, by=0.004, bz=-0.010, bp=0.8, br=0.8, nk=2, hd=-2, rp=1.2, rz=0)}),
    (0.330, {**G_(0.354, 0.360, -0.238, 12, 20), **B_(wx=0.030, wy=0.485, wz=-0.204, faz=81, fel=10, fro=-5, byaw=3, by=0.026, bz=-0.012, bp=-0.7, br=-1.2, nk=-2, hd=1, rp=-0.8)}),
    (0.470, {**G_(0.350, 0.400, -0.236, 11, 24), **B_(wx=0.010, wy=0.475, wz=-0.240, faz=77, fel=8, fro=-7, byaw=2, by=0.012, bz=-0.006, bp=-0.2, br=-0.6, nk=0, hd=0, rp=0)}),
    (0.625, {**G_(0.349, 0.490, -0.282, 9, 33), **B_(wx=-0.150, wy=0.470, wz=-0.380, faz=42, fel=-3, fro=-19, byaw=-1.6, by=-0.004, bz=-0.010, bp=-0.6, br=1.0, nk=-2.5, hd=2)}),
    (0.730, {**G_(0.350, 0.530, -0.254, 3, 46), **B_(wx=-0.212, wy=0.508, wz=-0.350, faz=28, fel=5, fro=-27, byaw=0.3, by=0, bz=0.002, bp=0.1, br=-0.2, nk=0.6, hd=-0.5, eL=-8, eR=-8)}),
    (0.85, END)],
    shake=lambda t, p: add(p, wy=salin(t, .150, -.012, 15, 16), wz=salin(t, .150, .008, 17, 15), fro=salin(t, .152, 5, 13, 13), fel=salin(t, .155, 2.4, 15, 14), el=salin(t, .165, 3.0, 8, 9), az=salin(t, .175, 1.6, 7, 9), br=salin(t, .150, .6, 12, 14)))

# Yer Sarsan Darbe: at çöküp ön ayaklarını kaldırır, mızrak omzun üstünden geriye yaylanır; ikisi birden iner. Uç saplanır, zorlanarak sökülür, savrularak omza döner
skill('quakeSlam', 1.25, 0.35, 0.285, [
    (0.00, END),
    (0.055, B_(bz=-0.022, bp=-2.0, br=1.0, nk=-7, hd=6, rp=-3.0)),
    (0.100, {**G_(0.350, 0.410, -0.325, 12, 16), **B_(bz=-0.034, bp=-3.0, by=0.016, br=1.6, nk=-10, hd=8, rp=-4.6, rz=-0.030, wx=-0.180, wy=0.41, wz=-0.350, faz=30, fel=4, eL=-26, eR=-26)}),
    (0.205, {**G_(0.302, 0.470, -0.012, 7, 58), **B_(bz=0.026, bp=2.6, by=-0.020, br=-0.6, eb=0.45, gw=0.4, nk=1, hd=-9, rp=14, rz=0.045, wx=-0.215, wy=0.40, wz=-0.310, faz=24, fel=10, fro=-32, eL=-36, eR=-36)}),
    (0.255, {**G_(0.268, 0.450, 0.034, 4, 66), **B_(bz=0.040, bp=4.2, by=-0.044, br=1.2, eb=0.75, gw=0.55, nk=-1, hd=-13, rp=20, rz=0.055)}),
    (0.285, {**G_(0.262, 0.430, 0.042, 3, 68), **B_(sl=0, bz=0.044, bp=4.8, by=-0.052, br=1.8, eb=0.8, gw=0.6, nk=-1, hd=-14, rp=21, rz=0.055)}),
    (0.350, {**G_(0.334, 0.540, -0.130, -3, -41), **B_(sl=0.42, bz=-0.030, bp=-2.4, by=0.058, br=-1.8, eb=0.5, gw=0.9, nk=-3, hd=2, rp=-5.5, rz=-0.045, wx=-0.170, wy=0.50, wz=-0.345, faz=34, fel=0, fro=-20)}),
    (0.395, {**G_(0.332, 0.552, -0.170, -3, -44), **B_(sl=0.52, bz=-0.054, bp=-3.6, by=0.064, br=-2.4, eb=0.45, nk=-14, hd=9, rp=-8.0, rz=-0.062, wx=-0.165, wz=-0.372, fel=-4)}),
    (0.480, {**G_(0.334, 0.535, -0.128, -3, -41), **B_(sl=0.45, bz=-0.012, bp=-0.8, by=0.046, br=-0.6, nk=-10, hd=12, rp=-1.4, rz=-0.012, wx=-0.180, wz=-0.330, fel=4)}),
    (0.600, {**G_(0.334, 0.530, -0.134, -3, -41.6), **B_(sl=0.46, bz=-0.022, bp=-1.3, br=-0.9, eb=0.45, nk=-2, hd=1, rp=0.8, rz=0, wz=-0.345, eL=-18, eR=-18)}),
    (0.670, {**G_(0.332, 0.520, -0.150, -4, -42.6), **B_(sl=0.47, bz=-0.030, bp=-1.8, by=0.040, br=-1.8, gw=0.9)}),
    (0.760, {**G_(0.340, 0.385, -0.060, 3, -20), **B_(sl=0.28, bz=0.014, bp=2.0, by=-0.024, br=1.8, gw=0.7, eb=0.5, nk=3, hd=-3, rp=1.6, wx=-0.170, wy=0.50, wz=-0.315)}),
    (0.900, {**G_(0.350, 0.485, -0.180, 10, 34), **B_(sl=0.02, bz=0.002, bp=0.4, by=0.004, br=-0.8, gw=0.15, eb=0.1, nk=-1, hd=1, rp=0)}),
    (1.020, {**G_(0.350, 0.530, -0.238, 5, 52), **B_(sl=0, bz=-0.004, bp=-0.3, by=0, br=-0.3, gw=0, eb=0, nk=0, hd=0, wx=-0.205, wy=0.505, wz=-0.358, faz=29, fel=3, fro=-25, eL=0, eR=0)}),
    (1.25, END)], drag=dict(hd=0.02),
    shake=lambda t, p: add(p, gz=salin(t, .350, .008, 17, 14), gx=salin(t, .355, .004, 19, 14), el=salin(t, .362, 1.5, 17, 11), wz=salin(t, .362, .012, 9, 9), fro=salin(t, .37, 5, 8, 8), hdz=salin(t, .40, 5, 5, 7), eL=salin(t, .36, 10, 9, 7), eR=salin(t, .38, 10, 8, 7)))

# Hücum Borusu: gövde sola yatar, kalkan eyere asılır, boru ağza götürülürken nefes alınır; üç kabaran üfleyişte mızrak işaret için göğe kalkar
skill('hornBlow', 1.45, 0.25, 0.25, [
    (0.00, {**END}),
    (0.095, {**G_(0.345, 0.50, -0.275, 9, 33), **B_(wx=-0.270, wy=0.290, wz=-0.520, faz=10, fel=-24, fro=10, br=-3.4, bz=-0.020, bp=-1.2, byaw=-4, nk=-4, hd=3, rp=-1.0)}),
    (0.120, {**B_(wx=-0.270, wy=0.270, wz=-0.520, faz=16, fel=-16, fro=30, sf=1)}),
    (0.215, {**G_(0.348, 0.50, -0.215, 10, 46), **B_(wx=-0.121, wy=0.212, wz=-0.200, faz=73, fel=45, fro=79, br=1.4, bz=0.012, bp=1.6, by=-0.008, byaw=0.5, nk=6, hd=-5, rp=1.6, eL=10, eR=10)}),
    (0.250, {**B_(wx=-0.118, wy=0.214, wz=-0.194, faz=74, fel=47, fro=81, br=1.0, bz=0.004, bp=0.4, by=0.004, byaw=0)}),
    (0.330, {**G_(0.345, 0.505, -0.120, 10, 61), **B_(wx=-0.115, wy=0.221, wz=-0.180, faz=75, fel=50, fro=83, bp=3.0, br=0.6, bz=0.004, nk=11, hd=-4, rp=3.4, rz=0.010)}),
    (0.860, {**G_(0.344, 0.505, -0.130, 10, 60), **B_(wx=-0.116, wy=0.218, wz=-0.184, faz=74.7, fel=49, fro=82.4, bp=2.6, br=0.4, by=0, bz=0.002, nk=8, hd=-3, rp=2.2, rz=0.004)}),
    (0.960, {**G_(0.345, 0.50, -0.200, 10, 48), **B_(wx=-0.124, wy=0.212, wz=-0.206, fel=44, fro=78, bp=-0.8, bz=-0.010, br=-0.4, eL=0, eR=0, nk=2, hd=1)}),
    (1.110, {**G_(0.348, 0.50, -0.285, 9, 34), **B_(wx=-0.270, wy=0.270, wz=-0.520, faz=16, fel=-16, fro=30, sf=1, br=-2.6, bz=-0.014, bp=-0.8, byaw=-3, nk=-3, hd=2, rp=-0.6, rz=0)}),
    (1.150, {**B_(wx=-0.270, wy=0.290, wz=-0.510, faz=12, fel=-22, fro=10, sf=1)}),
    (1.250, {**G_(0.350, 0.53, -0.250, 4, 48), **B_(sf=0, wx=-0.232, wy=0.49, wz=-0.395, faz=24, fel=-3, fro=-18, br=0.4, bz=0.002, bp=0.1, byaw=0.4)}),
    (1.340, B_(wx=-0.212, wy=0.512, wz=-0.352, faz=28.5, fel=4.5, fro=-28, br=0, bz=0, bp=0, byaw=0, nk=0.6, hd=0, rp=0)),
    (1.45, END)],
    shake=lambda t, p: (lambda k: add(p, wz=0.0018 * k * S(t * 9), fel=0.6 * k * S(t * 9), bp=0.9 * k * S(t * 4.6 + .1), bz=0.0035 * k * S(t * 4.6 + .1), el=1.5 * k * S(t * 4.6 - .12), gz=0.008 * k * S(t * 4.6), nk=1.8 * k * S(t * 2.3), hdz=3 * k * S(t * 1.6), rz=0.006 * k * S(t * 4.6 + .3), rr=0.6 * k * S(t * 2.3 + .2)))(env(t, 0.27, 0.36, 0.78, 0.95)),
    horn=(0.115, 1.130))

# Yarma Hücumu: dizgin çekilir, uç bir an kalkar; mızrak koltuk altına çakılır, gövde atın boynuna kapanır, dalış boyunca (0,6 sn) dörtnalın vuruşuyla titrer; sonda at frenler
C_ = {**G_(0.236, 0.470, -0.186, -1.7, 1.6)}
skill('chargeCouch', 1.10, 0.10, 0.10, [
    (0.00, END),
    (0.045, {**G_(0.342, 0.400, -0.196, 5, 50), **B_(by=-0.024, bz=0.010, bp=1.8, br=1.4, nk=6, hd=-8, rp=4.5, rz=0.010, wx=-0.170, wy=0.42, wz=-0.330, faz=36, eL=-26, eR=-26)}),
    (0.100, {**C_, **B_(by=0.046, bz=-0.030, bp=-2.0, br=-2.6, nk=-12, hd=10, rp=-3.8, rz=-0.012, eL=-36, eR=-36, wx=-0.120, wy=0.520, wz=-0.300, faz=48, fel=7, fro=-17)}),
    (0.140, {**C_, 'gy': 0.505, 'gz': -0.198, 'el': -1.0, **B_(by=0.060, bz=-0.040, bp=-2.6, br=-3.2, nk=-16, hd=13)}),
    (0.205, {**C_, 'gy': 0.468, 'gz': -0.180, 'el': 2.8, **B_(by=0.040, bz=-0.026, bp=-1.5, br=-2.2, nk=-11, hd=9, rp=-1.6, rz=0)}),
    (0.540, {**C_, 'gy': 0.492, **B_(by=0.050, bz=-0.030, bp=-2.0, br=-2.5, nk=-14, hd=11, rp=-2.2, wx=-0.120, wy=0.520, wz=-0.300, faz=48, fel=7, fro=-17, eL=-36, eR=-36)}),
    (0.610, {**C_, 'gy': 0.400, 'gz': -0.178, 'el': 5.5, **B_(by=-0.018, bz=-0.006, bp=1.8, br=0.8, nk=5, hd=-8, rp=5.0, rz=0.012, wy=0.44, wz=-0.320)}),
    (0.690, {**C_, 'gy': 0.462, 'gz': -0.196, 'el': 1.0, **B_(by=0.014, bz=-0.012, bp=-0.8, br=-0.6, nk=-5, hd=3, rp=-2.0, rz=-0.008, wy=0.50)}),
    (0.850, {**G_(0.340, 0.470, -0.196, 9, 38), **B_(by=0, bz=0.002, bp=0.5, br=0.6, nk=1, hd=0, rp=0.4, rz=0, eL=-8, eR=-8, wx=-0.180, wy=0.495, wz=-0.335, faz=32, fel=3, fro=-23)}),
    (0.960, {**G_(0.351, 0.528, -0.244, 4, 50), **B_(bz=0, bp=0, br=-0.2, nk=0, rp=0)}),
    (1.10, END)],
    shake=lambda t, p: (lambda k: add(p, gz=0.010 * k * S(t * 4.6), el=1.1 * k * S(t * 4.6 - .15) + 0.35 * k * S(t * 17), az=0.5 * k * S(t * 4.6 - .3), wz=0.010 * k * S(t * 4.6 - .1), fro=2.4 * k * S(t * 4.6 - .2), bz=0.005 * k * S(t * 4.6 + .08), nk=3.0 * k * S(t * 4.6 + .22), hd=-2.4 * k * S(t * 4.6 + .12), rp=1.5 * k * S(t * 4.6 + .25)))(env(t, 0.14, 0.24, 0.50, 0.60)))

# Gök Mızrağı: üç parça. HOLD_ üçünün ortak pozudur (parçalar birbirine tam oturur)
HOLD_ = {**G_(0.300, 0.320, -0.026, -3.2, 2.2), **B_(eb=1, gw=1, byaw=5, by=-0.034, bz=0.010, bp=0.8, br=2.8, nk=2, wx=-0.125, wy=0.575, wz=-0.255, faz=36, fel=14, fro=-30, eL=-14, eR=-14, hd=0, rp=0)}
skill('spearReady', 0.30, 0.30, 0.30, [
    (0.00, END),
    (0.075, {**G_(0.356, 0.415, -0.318, 12, 16), **B_(bz=-0.024, bp=-1.8, br=0.8, byaw=1, nk=-4, hd=3, rp=-1.6, wx=-0.200, wy=0.48, wz=-0.385)}),
    (0.170, {**G_(0.334, 0.430, -0.030, 5, 34), **B_(eb=0.5, gw=0.10, bz=0.014, bp=1.8, by=-0.020, byaw=4, br=1.6, nk=5, hd=-4, rp=2.4)}),
    (0.200, B_(gw=0.22)),                             # sap ön kolun doğrultusundan geçerken avuç sapa çapraz durur, bilek kırılmaz
    (0.235, {**HOLD_, 'gy': 0.272, 'gz': -0.004, 'el': -0.6, 'byaw': 8, 'by': -0.052, 'bz': 0.016, 'bp': 1.4, 'br': 4.0, 'wy': 0.592, 'wz': -0.245, 'nk': 4, 'rp': 1.6, 'hd': -2}),
    (0.300, HOLD_)])
TREM = lambda p, t, k: add(p, gz=0.0022 * k * S(t * 9.375) + 0.005 * k * S(t / 1.6), gy=0.004 * k * S(t / 1.6 + .2), gx=0.0012 * k * S(t * 11.25), el=0.35 * k * S(t * 9.375 + .2) + 0.6 * k * S(t / 1.6 + .1),
                           az=0.22 * k * S(t * 11.25 + .3), byaw=0.7 * k * S(t / 1.6 - .1), wz=0.004 * k * S(t / 1.6 - .2), fel=0.8 * k * S(t / 1.6 - .25), nk=1.2 * k * S(t / 1.6 + .3), hdz=2.0 * k * S(t / .8))
CLIPS['spearHold'] = (64, 1.6, True, None, lambda u: TREM({**IDLE, **HOLD_}, u * 1.6, 1.0))
# Atış: omuz döner, dirsek arkadan gelir, bilek en son kırbaçlanır; kol gövdeyi savurup sola iner, el eyerden yeni mızrağı kapıp havaya diker
skill('spearThrow', 1.70, 0.13, 0.075, [
    (0.00, HOLD_),
    (0.045, B_(byaw=10, by=-0.058, br=4.6)),
    (0.075, {**HOLD_, 'gx': 0.340, 'gy': 0.185, 'gz': 0.016, 'el': 4.4, 'byaw': 12, 'by': -0.066, 'br': 5.0, 'bz': 0.018, 'bp': 1.8, 'wx': -0.095, 'wy': 0.620, 'wz': -0.235, 'faz': 42, 'fel': 17, 'nk': 5, 'hd': -4, 'rp': 3.0}),
    (0.130, {**G_(0.205, 0.670, 0.012, -3.0, -1.5), **B_(eb=0.75, gw=1, byaw=-6, by=0.066, bz=-0.008, bp=-2.6, br=-3.8, nk=-6, hd=5, rp=-3.0, wx=-0.215, wy=0.400, wz=-0.310, faz=24, fel=4, fro=-22)}),
    (0.180, {**G_(0.112, 0.690, -0.110, -9, -20), **B_(eb=0.45, gw=1, byaw=-11, by=0.084, bz=-0.024, bp=-4.0, br=-5.0, wy=0.375, wz=-0.330)}),
    (0.260, {**G_(0.098, 0.672, -0.150, -13, -30), **B_(eb=0.35, gw=0.9, byaw=-12.5, by=0.080, bz=-0.030, bp=-4.2, br=-5.4, nk=-4, hd=3, rp=0.4)}),
    (0.370, {**G_(0.070, 0.560, -0.360, -20, -44), **B_(eb=0.1, gw=0.7, byaw=-10, by=0.050, bz=-0.022, bp=-2.6, br=-3.0, nk=0, hd=0, rp=0.6)}),
    (0.500, {**G_(0.230, 0.350, -0.570, 28, -8), **B_(eb=0, gw=0, byaw=-1, by=0.006, bz=-0.010, bp=-0.4, br=0.4, nk=1, rp=0, wx=-0.200, wy=0.480, wz=-0.372, faz=30, fel=1, fro=-23)}),
    (0.640, {**G_(0.420, 0.225, -0.680, 76, 28), **B_(byaw=6, by=0, br=3.2, bz=-0.020, bp=-1.0, nk=-1)}),
    (0.720, {**G_(0.430, 0.240, -0.640, 74, 32), **B_(byaw=5, br=2.8, bz=-0.022)}),
    (0.840, {**G_(0.380, 0.430, -0.300, 30, 54), **B_(byaw=-1.5, br=-1.6, bz=0.008, bp=1.2, nk=3, hd=-2, rp=0.8)}),
    (0.950, {**G_(0.334, 0.545, -0.160, 0, 58), **B_(byaw=-1, br=-1.4, bz=0.010, bp=1.0)}),
    (1.090, {**G_(0.349, 0.528, -0.290, 5, 38), **B_(byaw=0.4, br=0.4, bz=-0.008, bp=-0.5, nk=-0.6, hd=0.5, rp=0, wx=-0.215, wy=0.51, wz=-0.372, faz=28, fel=2, fro=-26, eL=-4, eR=-4)}),
    (1.230, {**G_(0.350, 0.531, -0.256, 3.8, 45.5), **B_(byaw=0, br=0, bz=0, bp=0, nk=0, hd=0, wz=-0.362, fel=3, eL=0, eR=0)}),
    (1.70, END)], nolance=(0.135, 0.72))

# Sancak: mızrak aşağıdan yaylanıp göğe kalkarken sancak açılır, direk bütün ağırlıkla atın sağına çakılır, titrer; komutan üstüne abanır, yalın mızrağı söküp omzuna alır
skill('bannerPlant', 1.30, 0.30, 0.240, [
    (0.00, END),
    (0.045, B_(bz=-0.018, bp=-1.6, br=0.8, nk=-4, hd=3, rp=-1.6)),
    (0.075, {**G_(0.350, 0.415, -0.325, 12, 24), **B_(bz=-0.030, bp=-2.6, by=0.012, br=1.4, nk=-6, hd=4, rp=-2.2)}),
    (0.165, {**G_(0.318, 0.580, -0.060, -6, 40), **B_(sl=-0.34)}),
    (0.195, {**G_(0.322, 0.575, -0.010, -2, 56), **B_(sl=-0.46, bz=0.026, bp=3.0, br=-2.4, by=-0.014, eb=0.3, nk=4, hd=-6, rp=6.0, rz=0.020, wx=-0.235, wy=0.46, wz=-0.320, faz=24, fel=8, fro=-31, eL=-20, eR=-20)}),
    (0.240, {**G_(0.330, 0.555, 0.032, 5, 74), **B_(sl=-0.58, bz=0.036, bp=4.2, br=-3.0, by=-0.024, nk=3, hd=-8, rp=8.0, rz=0.026)}),
    (0.300, {**G_(0.346, 0.612, -0.330, 8, 83), **B_(sl=-0.66, bz=-0.044, bp=-3.4, br=3.0, by=0.044, eb=0, nk=-5, hd=3, rp=-3.0, rz=-0.024, wx=-0.200, wy=0.50, wz=-0.352, faz=29, fel=2, fro=-24)}),
    (0.340, {**G_(0.346, 0.616, -0.362, 8, 84), **B_(bz=-0.056, bp=-4.4, br=3.8, by=0.050, nk=-11, hd=7, rp=-4.4, rz=-0.034, wz=-0.378)}),
    (0.425, {**G_(0.348, 0.604, -0.326, 8, 82), **B_(sl=-0.66, bz=-0.018, bp=-1.4, br=1.2, by=0.030, nk=-5, hd=6, rp=-0.6, rz=-0.004, wz=-0.352)}),
    (0.560, {**G_(0.348, 0.600, -0.334, 8, 82), **B_(sl=-0.65, bz=-0.024, bp=-1.8, br=1.8, by=0.034, nk=-1, hd=0, rp=0, rz=0)}),
    (0.660, {**G_(0.349, 0.585, -0.345, 9, 79), **B_(sl=-0.62, bz=-0.030, bp=-2.2, br=2.2, by=0.030)}),
    (0.780, {**G_(0.342, 0.500, -0.120, 9, 62), **B_(sl=-0.24, bz=0.012, bp=1.6, br=-1.6, by=-0.010, nk=2, hd=-1)}),
    (0.940, {**G_(0.350, 0.500, -0.268, 10, 38), **B_(sl=0, bz=-0.008, bp=-0.6, br=0.4, by=0, nk=-0.5, hd=0, wx=-0.215, wy=0.51, wz=-0.365, faz=28, fel=3, fro=-26, eL=0, eR=0)}),
    (1.080, {**G_(0.350, 0.532, -0.250, 3, 48), **B_(bz=0.002, bp=0.2, br=-0.2, nk=0)}),
    (1.30, END)],
    shake=lambda t, p: add(p, el=salin(t, .302, 2.6, 13, 9), az=salin(t, .306, 2.2, 11, 8), gx=salin(t, .300, .005, 15, 13), gz=salin(t, .300, .006, 16, 14), wz=salin(t, .315, .010, 8, 8), fro=salin(t, .32, 4, 7, 7), eL=salin(t, .31, 9, 9, 7), eR=salin(t, .33, 9, 8, 7)),
    sancak=(0.06, 0.17, 0.31, 0.43))

# Kıyamet Darbesi: dizgin çekilir, at çöker; kalkan eyere asılır, iki el sapı kavrar. At şaha kalkarken mızrak göğe diker, tepede asılı kalır, geriye yaylanır;
# at ve mızrak bütün ağırlıkla birlikte iner. Uç saplı, komutan sapa abanmış soluklanır; söker, sol el kalkanı geri alır
skill('doomRear', 2.20, 1.10, 1.000, [
    (0.00, END),
    (0.110, {**G_(0.352, 0.430, -0.300, 10, 28), **B_(bz=-0.020, bp=-1.6, by=0.026, br=0.6, nk=9, hd=-12, rp=-2.6, rz=-0.026, wx=-0.185, wy=0.345, wz=-0.320, faz=30, fel=10, fro=-22, eL=-30, eR=-30)}),
    (0.190, {**G_(0.348, 0.400, -0.335, 9, 18), **B_(bz=-0.040, bp=-3.4, by=0.030, br=-1.0, byaw=-2, nk=-6, hd=-6, rp=-6.0, rz=-0.050, wx=-0.265, wy=0.310, wz=-0.500, faz=10, fel=-20, fro=5, sf=0)}),
    (0.235, {**B_(wx=-0.270, wy=0.270, wz=-0.520, faz=16, fel=-16, fro=10, sf=1, tw=0, br=-1.6)}),
    (0.400, {**G_(0.330, 0.440, -0.170, 7, 40), **B_(bz=-0.006, bp=0.4, by=0.004, br=-0.8, byaw=0, eb=0.1, gw=0.15, tw=1, ts=-0.30, wx=-0.05, wy=0.40, wz=-0.36, faz=40, fel=10, fro=-10, nk=-2, hd=-14, rp=9, rz=0.010)}),
    (0.640, {**G_(0.290, 0.500, 0.020, 4, 72), **B_(bz=0.022, bp=2.6, by=-0.018, br=-1.6, eb=0.3, gw=0.35, le=0.3, nk=-7, hd=-14, rp=27, rz=0.050, eL=-38, eR=-38)}),
    (0.860, {**G_(0.270, 0.500, 0.085, 3, 80), **B_(bz=0.034, bp=3.6, by=-0.026, br=-1.4, eb=0.5, gw=0.45, le=0.5, nk=-9, hd=-17, rp=33, rz=0.060)}),
    (0.945, {**G_(0.265, 0.455, 0.110, 3, 86), **B_(bz=0.042, bp=5.0, by=-0.044, br=-0.6, eb=0.75, gw=0.6, le=0.7, rp=34, rz=0.060)}),
    (1.000, {**G_(0.262, 0.430, 0.118, 3, 88), **B_(sl=0, bz=0.046, bp=5.8, by=-0.054, br=0, eb=0.85, gw=0.65, le=0.8, ts=-0.30, nk=-8, hd=-16, rp=33, rz=0.056)}),
    (1.100, {**G_(0.310, 0.620, -0.300, -9, -53), **B_(sl=-0.26, bz=-0.036, bp=-3.0, by=0.066, br=-1.4, eb=0.95, gw=0.9, le=0.45, ts=-0.24, nk=-2, hd=2, rp=-7.0, rz=-0.060)}),
    (1.150, {**G_(0.306, 0.632, -0.345, -9, -56), **B_(sl=-0.32, bz=-0.066, bp=-4.8, by=0.074, br=-2.0, eb=0.95, le=0.45, nk=-16, hd=10, rp=-11, rz=-0.085, eL=-30, eR=-30)}),
    (1.250, {**G_(0.319, 0.598, -0.300, -9, -53), **B_(sl=-0.30, bz=-0.018, bp=-1.4, by=0.056, br=-0.8, nk=-14, hd=14, rp=-2.0, rz=-0.020)}),
    (1.370, {**G_(0.317, 0.600, -0.316, -9, -54.2), **B_(sl=-0.31, bz=-0.032, bp=-2.2, by=0.054, br=-1.2, nk=-3, hd=3, rp=1.2, rz=0.004)}),
    (1.520, {**G_(0.317, 0.598, -0.310, -9, -53.8), **B_(sl=-0.31, bz=-0.026, bp=-1.8, by=0.050, br=-1.0, eb=0.95, gw=0.9, le=0.45, nk=-4, hd=2, rp=0.4, rz=0, eL=-18, eR=-18)}),
    (1.590, {**G_(0.312, 0.590, -0.336, -10, -55.5), **B_(sl=-0.31, bz=-0.038, bp=-2.8, br=-2.0, ts=-0.24, tw=1, wx=-0.20, wy=0.36, wz=-0.46, faz=20, fel=-8, fro=0)}),
    (1.695, {**G_(0.340, 0.430, -0.120, 2, -16), **B_(sl=-0.16, bz=0.012, bp=1.8, by=-0.020, br=1.6, gw=0.7, eb=0.5, le=0.2, nk=3, hd=-2, rp=1.4)}),
    (1.740, B_(tw=0)),
    (1.780, {**G_(0.345, 0.450, -0.150, 9, 16), **B_(sl=0, wx=-0.250, wy=0.300, wz=-0.480, faz=14, fel=-14, fro=10, sf=1, br=-0.8, byaw=-2, gw=0.35, eb=0.25)}),
    (1.845, {**B_(wx=-0.270, wy=0.280, wz=-0.515, faz=14, fel=-18, fro=10, sf=1, br=-2.0)}),
    (1.930, {**G_(0.351, 0.525, -0.232, 6, 50), **B_(bz=-0.004, bp=0, by=0, byaw=0, gw=0, eb=0, le=0, nk=0, hd=0, rp=0, sf=0, wx=-0.240, wy=0.460, wz=-0.420, faz=22, fel=-6, fro=-16)}),
    (2.050, {**G_(0.350, 0.530, -0.266, 4, 42), **B_(bz=0, br=0.2, wx=-0.212, wy=0.512, wz=-0.350, faz=28, fel=5, fro=-27, eL=0, eR=0)}),
    (2.20, END)], drag=dict(hd=0.012),
    shake=lambda t, p: (lambda k, j: add(p, gz=0.004 * k * S(t * 9) + salin(t, 1.10, .009, 16, 11), el=0.9 * k * S(t * 9 + .2) + salin(t, 1.112, 1.7, 16, 9), gx=0.0015 * k * S(t * 11) + salin(t, 1.105, .005, 18, 12), rr=1.6 * k * S(t * 2.6), nk=2.0 * k * S(t * 5.2), hdz=5 * k * S(t * 2.8) + salin(t, 1.17, 6, 4.5, 6), nkz=2.5 * k * S(t * 2.8 + .1),
                                                      bz=0.006 * j * S(t * 2.6), bp=0.6 * j * S(t * 2.6), eL=6 * k * S(t * 6) + salin(t, 1.11, 12, 8, 6), eR=6 * k * S(t * 6 + .3) + salin(t, 1.13, 12, 7, 6)))(env(t, .45, .62, .90, 1.0), env(t, 1.25, 1.35, 1.45, 1.6)))


def rx(a): c, s = math.cos(a), math.sin(a); return np.array([[1, 0, 0], [0, c, -s], [0, s, c]])
def ry(a): c, s = math.cos(a), math.sin(a); return np.array([[c, 0, s], [0, 1, 0], [-s, 0, c]])
def rz(a): c, s = math.cos(a), math.sin(a); return np.array([[c, -s, 0], [s, c, 0], [0, 0, 1]])
rad = math.radians


def basis(y, z):
    """Y ekseni verilen, Z ona en yakın dik yön olan dönüş"""
    y = nrm(y); z = nrm(np.asarray(z) - y * np.dot(z, y))
    return np.stack([np.cross(y, z), y, z], 1)


def donus(P, Q, k):
    """P → Q en kısa yoldan, k ağırlığıyla"""
    R = P.T @ Q; c = min(1, max(-1, (np.trace(R) - 1) / 2)); a = math.acos(c)
    if a < 1e-6: return P
    v = A(R[2, 1] - R[1, 2], R[0, 2] - R[2, 0], R[1, 0] - R[0, 1]); n = np.linalg.norm(v)
    if n < 1e-6: return P if k < 0.5 else Q
    v = v / n; K = np.array([[0, -v[2], v[1]], [v[2], 0, -v[0]], [-v[1], v[0], 0]])
    return P @ (np.eye(3) + math.sin(a * k) * K + (1 - math.cos(a * k)) * K @ K)


def solve(p):
    """Poz değerleri → bütün kemiklerin (R, T) küresel dönüşümü"""
    M = {}
    # at: gövde eyerin altında döner; boyun üç eklemde bükülür
    piv = A(0, -0.10, -1.1)
    R = rz(0) @ rx(rad(p['rp'])) @ ry(rad(p['rr']))
    M['root'] = (R, piv + R @ (PIVOT['root'] - piv) + A(0, 0, p['rz']))
    par = 'root'
    for b, k in (('n1', 0.40), ('n2', 0.35), ('n3', 0.25)):
        Rl = rz(rad(-p['nkz'] * k)) @ rx(rad(p['nk'] * k)) @ ry(rad(p['nr'] * k))
        Rp, Tp = M[par]
        M[b] = (Rp @ Rl, Tp + Rp @ (PIVOT[b] - PIVOT[par])); par = b
    Rp, Tp = M['n3']
    M['head'] = (Rp @ rz(rad(-p['hdz'])) @ rx(rad(p['hd'])), Tp + Rp @ (PIVOT['head'] - PIVOT['n3']))
    Rp, Tp = M['head']
    for b, sx, k in (('earL', -1, 'eL'), ('earR', 1, 'eR')):
        a = p[k]                                      # + öne, - geriye yatar ve yana açılır
        M[b] = (Rp @ rx(rad(-a)) @ ry(rad(sx * max(0, -a) * 0.35)), Tp + Rp @ (PIVOT[b] - PIVOT['head']))
    # kolların ortak hareketi: göz çevresinde
    RB = rz(rad(-p['byaw'])) @ rx(rad(p['bp'])) @ ry(rad(p['br']))
    TB = A(p['bx'], p['by'], p['bz'])

    def dirv(az, el):
        a, e = rad(az), rad(el)
        return A(math.sin(a) * math.cos(e), math.cos(a) * math.cos(e), math.sin(e))
    up = A(0, 0, 1)
    # sağ: mızrak ve tutuş noktası verili
    So = A(HX, HY, HZ_)
    G, D = A(p['gx'], p['gy'], p['gz']), dirv(p['az'], p['el'])
    f = nrm(G - So + A(-0.05, 0.25, 0.10))
    over = 0.6 * min(1, 1.5 * max(p['gw'], p['eb']))
    for _ in range(12):
        upf = nrm(up - f * f[2])
        Zh = nrm(D * (0.55 + 0.45 * p['gw']) + upf * (0.45 - 0.45 * p['gw']))
        Rh = basis(f, Zh)
        y_ = f - Zh * f.dot(Zh)
        if over > 0:                                  # sap ön kolun doğrultusundan geçerken yumruk tek karede dönmesin: bilek sapın sağından dolanır
            y_ = y_ + nrm(A(-1, 0, 0) + Zh * Zh[0]) * over * math.exp(-float(y_.dot(y_)) / 0.30)
        Rh = np.stack([np.cross(nrm(y_), Zh), nrm(y_), Zh], 1)
        W = G - Rh @ G_OFF['R']
        d = W - So
        L = np.linalg.norm(d)
        Sr = So if L < (L1 + L2) * 0.985 else W - d / L * (L1 + L2) * 0.985      # uzanışta omuz da ileri gider
        d = W - Sr; L = max(np.linalg.norm(d), 0.16); dn = d / np.linalg.norm(d)
        a = (L1 * L1 - L2 * L2 + L * L) / (2 * L)
        h = math.sqrt(max(0, L1 * L1 - a * a))
        po = A(0.62, -0.35, -0.70) + A(0.38, 0.05, 0.75) * p['eb']
        pole = nrm(po - dn * np.dot(po, dn))
        E = Sr + dn * a + pole * h
        f = nrm(f * 0.4 + nrm(W - E) * 0.6)
    M['uaR'] = (basis(E - Sr, up), Sr)
    zf = Rh[:, 2]
    if over > 0:                                      # ön kolun burulması elle aynı kalır (yalnız bilek bükülür): sap kolla aynı doğrultudayken de tanımlıdır
        y_, fd = Rh[:, 1], nrm(W - E); ax = np.cross(y_, fd); c_ = float(y_.dot(fd))
        zf = zf + (np.cross(ax, zf) + np.cross(ax, np.cross(ax, zf)) / (1 + c_)) * (over / 0.6)
    M['faR'] = (basis(W - E, zf), E)
    M['haR'] = (Rh, W)
    M['lance'] = (np.stack([np.cross(nrm(Rh[:, 1] - D * D.dot(Rh[:, 1])), D), nrm(Rh[:, 1] - D * D.dot(Rh[:, 1])), D], 1), G + D * p['sl'])
    # sol: ön kol verili (kalkan ona bağlı)
    W, f = A(p['wx'], p['wy'], p['wz']), dirv(p['faz'], p['fel'])
    Rf = basis(f, up) @ ry(rad(p['fro']))
    E = W - f * L2
    Sl = A(-HX, HY, HZ_)
    d = E - Sl
    Rhl = Rf
    if p['tw'] > 0:                                   # sol yumruk mızrağın sapında: hedef sapın üstünde, omuz-dirsek yine ters kinematik
        k, GL = p['tw'], G + D * p['ts']
        fl = nrm(GL - Sl + A(0.05, 0.25, 0.10))
        for _ in range(12):
            y_ = nrm(fl - D * fl.dot(D)); R2 = np.stack([np.cross(y_, D), y_, D], 1)
            W2 = GL - R2 @ G_OFF['L']
            dl = W2 - Sl; Ll = np.linalg.norm(dl); S2 = Sl if Ll < (L1 + L2) * 0.985 else W2 - dl / Ll * (L1 + L2) * 0.985
            dl = W2 - S2; Ll = max(np.linalg.norm(dl), 0.16); dn = nrm(dl)
            a = (L1 * L1 - L2 * L2 + Ll * Ll) / (2 * Ll); h = math.sqrt(max(0, L1 * L1 - a * a))
            po = A(-0.62, -0.35, -0.70) + A(-0.30, 0.05, 0.60) * p['le']
            E2 = S2 + dn * a + nrm(po - dn * np.dot(po, dn)) * h
            fl = nrm(fl * 0.4 + nrm(W2 - E2) * 0.6)
        W = W * (1 - k) + W2 * k
        f = nrm(f * (1 - k) + nrm(W2 - E2) * k); E = W - f * L2; d = E - (Sl * (1 - k) + S2 * k)
        Rhl = donus(Rf, R2, k)
        Rf = basis(f, Rhl[:, 2])
    M['uaL'] = (basis(d, up), E - nrm(d) * L1)
    M['faL'], M['haL'] = (Rf, E), (Rhl, W)
    M['shield'] = (Rf, W + Rf @ G_OFF['L'])
    if p['sf'] > 0:
        Ra, Ta = M['shield']
        Rs = basis(dirv(p['saz'], p['sel']), up) @ ry(rad(p['sro']))
        k = p['sf']
        y = Ra[:, 1] * (1 - k) + Rs[:, 1] * k
        M['shield'] = (basis(y, Ra[:, 2] * (1 - k) + Rs[:, 2] * k), Ta * (1 - k) + A(p['sx'], p['sy'], p['sz']) * k)
    for b in BONES[BONES.index('uaR'):N_ANIM]:
        R, T = M[b]
        M[b] = (RB @ R, RB @ T + TB)
    return M


def put_anim(pk):
    F3 = np.array([[1, 0, 0], [0, 0, 1], [0, -1, 0]], float)      # (x, y, z) → (x, z, -y)
    rows, info, at = [], {}, 0
    for name, (n, dur, loop, hit, fn) in CLIPS.items():
        for i in range(n):
            M = solve(fn(i / (n if loop else n - 1)))
            fr = []
            for b in BONES[:N_ANIM]:
                R, T = M[b]
                t = (T - R @ PIVOT[b]) * SCALE
                fr.append(np.c_[F3 @ R @ F3.T, F3 @ t])
            rows.append(fr)
        info[name] = {'at': at, 'n': n, 'loop': loop, 'dur': dur, 'hit': hit, **EK.get(name, {})}
        at += n
    pk.put(NAME + '.anim', np.array(rows, np.float32))
    u = pk.meta['units'][NAME]
    piv = {k: [round(float(x), 5) for x in F3 @ v * SCALE] for k, v in PIVOT.items()}
    u.update(bones=BONES, parents=PARENT, animBones=N_ANIM, pivots=piv, frames=at, clips=info, speed={'walk': 2.0, 'run': 8.0},
             gait='idle walk gallop'.split(), bit=[[round(float(x), 5) for x in F3 @ (chain(HEAD, HEAD_R, 0.84, (0 if sx > 0 else 180) - sx * 28, 1.10) + A(sx * 0.012, -0.03, 0)) * SCALE] for sx in (-1, 1)])


def base_pixels():
    """--mesh: köşe rengi, yeniden pişirmeden var olan dokudan"""
    import bpy
    im = bpy.data.images.load(os.path.join(OUT, NAME + '_base.webp'))
    if im.size[0] != SIZE: return None
    a = np.empty(SIZE * SIZE * 4, np.float32)
    im.pixels.foreach_get(a)
    return np.round(a.reshape(SIZE, SIZE, 4)[:, :, :3] * 255).astype(np.uint8)


def main():
    path = os.path.join(OUT, NAME + '.kfp')
    t0 = time.time()
    if '--anim' in ARGS:
        pk = Pack.load(path)
        old = pk
        pk = Pack(); pk.meta = old.meta
        for k, (c, at, n) in old.arr.items():
            if not k.endswith('.anim'):
                T = {'f4': np.float32, 'u4': np.uint32, 'u2': np.uint16, 'i2': np.int16, 'u1': np.uint8, 'i1': np.int8}[c]
                pk.put(k, np.frombuffer(bytes(old.blob), T, n, at))
        build_parts(0.3)                              # PIVOT['tip'] gibi model ölçüleri
    else:
        hi = build_parts(1.0)
        rects_i = pack_uv(hi, 5 if SIZE > 1024 else 3)
        rects = {p.name: rects_i[i] for i, p in enumerate(hi) if i in rects_i}
        base = base_pixels() if '--mesh' in ARGS else bake([p for p in hi if p.share == p.name], rects)
        pk = Pack()
        pk.meta['units'] = {NAME: {'hi': geometry(pk, 'hi', 1.0, rects, base), 'lo': geometry(pk, 'lo', 0.5, rects, base)}}
    put_anim(pk)
    pk.save(path)
    print(f'[fp] bitti {time.time() - t0:.1f}s')


if __name__ == '__main__':
    main()
