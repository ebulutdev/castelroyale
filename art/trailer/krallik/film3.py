# SON NEFES — 40 sn'lik kısa film: ok, rüya, uyanış, FPV savaş, veda.
#   blender -b -P film3.py -- --out=klasör [--frames=a-b] [--step=n] [--list=..] [--scale=100] [--samples=40] [--resume]
import bpy, sys, os, math, time
import numpy as np
from mathutils import Vector, Quaternion, Matrix
D = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, D)
import zaman3 as Z, asker as A, yapi as Y, malzeme as ML, doga as DG
from zaman3 import BEAT, BAR, ss, S

OPT = dict(a[2:].split('=', 1) if '=' in a else (a[2:], '1') for a in sys.argv[sys.argv.index('--') + 1:] if a.startswith('--'))
TAU = 2 * math.pi
rng = np.random.default_rng(7)
t_start = time.time()
v3 = lambda *a: np.array(a, float)
lerp = lambda a, b, w: np.asarray(a, float) * (1 - w) + np.asarray(b, float) * w
s5 = lambda a, b, x: (lambda u: u * u * u * (u * (6 * u - 15) + 10))(min(max((x - a) / (b - a), 0.), 1.))
win = lambda a, b, c, d, x: float(ss(a, b, x)) * (1 - float(ss(c, d, x)))

# ================================================================ ışık: (film sn, değerler). Kesmelerde anlık geçiş.
K = DG.K
GECE = K(-6, 0., (1., .3, .1), .80, (.040, .046, .075), (.030, .036, .062), (.016, .022, .045), (.006, .009, .024), (.06, .065, .09), .42, 1.25, (.030, .034, .052), .0030, .55, 0., 0., 1.)
GECE2 = K(-6, 0., (1., .3, .1), .55, (.10, .045, .030), (.05, .030, .035), (.020, .018, .030), (.006, .007, .016), (.12, .06, .05), .36, 1.05, (.050, .028, .024), .0030, .75, 0., 0., 1.)
CAYIR = K(7.5, 6.2, (1., .66, .36), 0., (1.0, .62, .30), (.80, .58, .44), (.30, .45, .72), (.07, .20, .55), (1., .66, .40), .9, .74, (1., .66, .40), .0010, .30, 0., 0., .0)
CAYIR2 = K(4.5, 7.2, (1., .58, .28), 0., (1.0, .58, .26), (.95, .58, .38), (.50, .50, .64), (.20, .30, .55), (1., .62, .36), 1.15, 1.0, (1., .62, .34), .0028, .45, 0., 0., .0)
SAFAK_ = K(-1.5, .25, (1., .42, .22), .25, (.55, .24, .16), (.30, .17, .19), (.11, .11, .19), (.035, .05, .10), (.40, .22, .20), .58, 1.05, (.26, .16, .15), .0022, .60, 0., 0., .75)
SAFAK2 = K(1.5, 2.2, (1., .50, .26), .05, (1.0, .46, .22), (.70, .38, .32), (.26, .26, .38), (.07, .12, .27), (.85, .45, .32), .80, 1.0, (.55, .34, .26), .0016, .45, 0., 0., .45)
DG.ISIK = [(0., GECE), (Z.GECIS - .001, GECE), (Z.GECIS, CAYIR), (Z.KARAR, CAYIR), (Z.UYAN - .05, CAYIR2), (Z.UYAN, GECE2), (Z.SAFAK, GECE2), (Z.SAVAS_SON, SAFAK_), (37., SAFAK2), (40., SAFAK2)]

# ================================================================ sahne
bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
air = ML.make_air()
img = ML.heraldry('')
ML.N.serpinti = True
m_as = ML.soldiers(img)
ML.N.serpinti = False
m_yp = ML.buildings(img)
sky = DG.Sky(sc)
C_ = {}


def coll(n):
    if n not in C_:
        C_[n] = bpy.data.collections.new(n)
        sc.collection.children.link(C_[n])
    return C_[n]


def obj(me, c, loc=(0, 0, 0), rz=0., scale=1., color=None):
    o = bpy.data.objects.new(me.name, me)
    o.location, o.rotation_euler.z = loc, rz
    o.scale = (scale,) * 3 if np.size(scale) == 1 else scale
    if color is not None:
        o.color = color
    coll(c).objects.link(o)
    return o


KC = [(*ML.kcol(k), k / 10) for k in range(8)]
MAVI = (KC[0][0] * .55, KC[0][1] * .62, KC[0][2] * .95, KC[0][3])          # kahramanın pelerini: koyu, asil mavi
KIRMIZI = KC[1]

# ================================================================ vadi: çamurlu yol, iki yanda yamaç
X0, X1, Y0, Y1, STP = -130., 130., -90., 170., .5
ax_, ay_ = np.arange(X0, X1 + .01, STP), np.arange(Y0, Y1 + .01, STP)
XX, YY = np.meshgrid(ax_, ay_, indexing='ij')
r_ = np.random.default_rng(3)


def snz(x, y, oct_=5, sc_=.02, seed=0):
    rr = np.random.default_rng(seed)
    v, a, f = 0., 1., sc_
    for _ in range(oct_):
        th = rr.uniform(0, TAU, 3)
        v = v + a * np.sin(x * f * math.cos(th[0]) + y * f * math.sin(th[0]) + th[1]) * np.sin(x * f * math.sin(th[2]) * 1.3 - y * f * math.cos(th[2]) * 1.1 + th[0])
        a, f = a * .5, f * 2.07
    return v


def vadi_h(x, y):
    yol = 1.6 * np.sin(y / 23.) + .8 * np.sin(y / 9.3 + 1)          # yol hafifçe kıvrılır
    d = x - yol
    h = 16 * (1 - np.exp(-(d / 34.) ** 2)) * (1 + .35 * np.sin(y / 31. + np.sign(d))) + 2.2 * snz(x, y, 5, .03, 1) * ss(4, 18, np.abs(d))
    h = h + .35 * snz(x, y, 4, .25, 2)
    tek = np.exp(-((np.abs(d) - .85) / .22) ** 2) * np.exp(-(d / 3.) ** 2)          # tekerlek izleri
    return h - .10 * tek - .18 * np.exp(-(d / 2.6) ** 2), np.exp(-(d / 3.4) ** 2), yol


hmap, yolm, _ = vadi_h(XX, YY)
gukur = np.clip(snz(XX, YY, 3, .35, 5) * 1.4 - .25, 0, 1) * ss(5, 1, np.abs(XX - (1.6 * np.sin(YY / 23.) + .8 * np.sin(YY / 9.3 + 1))))
hmap = hmap - .06 * gukur


def H(x, y):
    x, y = np.atleast_1d(np.asarray(x, float)), np.atleast_1d(np.asarray(y, float))
    u, v = np.clip((x - X0) / STP, 0, hmap.shape[0] - 1.01), np.clip((y - Y0) / STP, 0, hmap.shape[1] - 1.01)
    i, j = u.astype(int), v.astype(int)
    a, b = u - i, v - j
    return hmap[i, j] * (1 - a) * (1 - b) + hmap[i + 1, j] * a * (1 - b) + hmap[i, j + 1] * (1 - a) * b + hmap[i + 1, j + 1] * a * b


gz = lambda p: float(H(p[0], p[1])[0])
YOL = lambda y: 1.6 * math.sin(y / 23.) + .8 * math.sin(y / 9.3 + 1)


def mat_camur():
    """Islak çamur: yol izleri, su birikintileri ayı ve ateşi yansıtır; yamaçlarda ölü çimen"""
    n = ML.N('d_camur')
    p = n.pos()
    a = n.sep(n.attr('a'))
    up = n.up()
    b, m, f, ff = n.noise(p, .05, 6, .6), n.noise(p, .4, 7, .62), n.noise(p, 2.6, 7, .66), n.noise(p, 14, 6, .7)
    mud = n.mix(n.rng(m, .3, .7), (.030, .021, .015), (.075, .052, .034))
    mud = n.mix(1., mud, n.mix(f, (.6, .6, .6), (1.35, 1.35, 1.35)), 'MULTIPLY')
    cim = n.mix(n.rng(b, .3, .7), (.040, .040, .016), (.085, .070, .030))
    cim = n.mix(n.math('MULTIPLY', n.rng(ff, .45, .7), .6), cim, (.10, .085, .045))
    yol = n.rng(n.math('ADD', a[0], n.math('MULTIPLY_ADD', m, .7, -.35)), .25, .6)
    c = n.mix(yol, cim, mud)
    su = n.math('MULTIPLY', n.rng(n.math('ADD', a[1], n.math('MULTIPLY_ADD', f, .3, -.15)), .25, .45), yol)
    c = n.mix(su, c, (.010, .008, .007))
    ro = n.mixf(su, n.mixf(yol, .85, .42), .03)
    h = n.math('ADD', n.math('MULTIPLY', f, .5), n.math('ADD', n.math('MULTIPLY', ff, .25), n.math('MULTIPLY', m, 1.2)))
    bs = n.n('ShaderNodeBsdfPrincipled')
    n.set(bs.inputs['Base Color'], c)
    n.set(bs.inputs['Roughness'], ro)
    bs.inputs['Specular IOR Level'].default_value = .5
    n.set(bs.inputs['Normal'], n.bump(n.mixf(su, h, 0.), .8, .12))
    o = n.n('ShaderNodeOutputMaterial')
    n.t.links.new(bs.outputs[0], o.inputs[0])
    return n.m


obj(DG.grid_mesh('vadi', ax_, ay_, hmap, (yolm, gukur, 0 * XX), mat_camur()), 'vadi')
print('vadi', hmap.shape, round(time.time() - t_start), 'sn', flush=True)

# ---- vadinin çevresi: yamaçlarda çam, kaya
lf = DG.mat_leaf('d_igne', (.010, .022, .010), (.030, .050, .020), snow=0.)
cams = [DG.conifer(i, [ML.M['timber'], lf]) for i in range(4)]
for i in range(900):
    x, y = r_.uniform(X0 + 5, X1 - 5), r_.uniform(Y0 + 5, Y1 - 5)
    d = abs(x - YOL(y))
    if d < 22 + 6 * math.sin(y * .1) or r_.random() > ss(20, 45, d):
        continue
    obj(cams[i % 4], 'vadi', (x, y, gz((x, y)) - .3), r_.uniform(0, TAU), r_.uniform(.7, 1.25))
rm = DG.mat_rock()
rks = [DG.rockmesh(i, rm) for i in range(4)]
for i in range(260):
    x, y = r_.uniform(-70, 70), r_.uniform(-40, 120)
    d = abs(x - YOL(y))
    if d < 6:
        continue
    s_ = r_.uniform(.3, 1.4) * (1 + ss(10, 40, d))
    obj(rks[i % 4], 'vadi', (x, y, gz((x, y)) - s_ * .3), r_.uniform(0, TAU), (s_, s_ * .9, s_ * .8))

# ---- yolun iki yanında kazık barikatları ve araba enkazı: uyanışta yanarlar
fires = []              # [konum, boy, başlangıç sn, bitiş sn]
kz_ = ML.build_mesh('kazik', Y.kazik_hatti(9.0), m_yp)
for sg in (-1, 1):
    for y in np.arange(-14, 58, 9.6):
        x = YOL(y) + sg * (7.2 + 1.2 * math.sin(y))
        a = math.atan2(YOL(y + 1) - YOL(y - 1), 2) + math.pi / 2
        obj(kz_, 'vadi', (x, y, gz((x, y)) - .1), -a + math.pi / 2 if sg > 0 else -a - math.pi / 2, color=KC[0])
        if y > -6:
            for q in (-3., 0., 3.2):
                fires.append([v3(x + q * .1, y + q, gz((x, y + q)) + .25), r_.uniform(.9, 1.6), Z.UYAN - r_.uniform(.2, 1.5), 1e9])
for x, y, s_ in ((-3.5, 9, 1.5), (4.8, 15, 1.3), (-5.6, 22, 1.7), (3.9, 27.5, 1.2), (-2.6, 31, 1.4), (6.2, 5, 1.1), (-6.8, 2, 1.2), (5.5, 36, 1.6), (-4.4, 40, 1.3)):
    fires.append([v3(YOL(y) + x, y, gz((YOL(y) + x, y)) + .05), s_, Z.UYAN - 1.0, 1e9])
NFIX = len(fires)

# ================================================================ çayır (rüya): ayrı bir yer, altın ışık
MY = 4000.
q_ = np.linspace(-1, 1, 260)
cx = np.sign(q_) * np.abs(q_) ** 1.8 * 900
CX, CY = np.meshgrid(cx, cx + MY, indexing='ij')


def cayir_h(x, y):
    return 1.2 * snz(x, y - MY, 4, .012, 9) + 9 * ss(150, 600, np.hypot(x, y - MY)) * (1 + .6 * snz(x, y, 3, .004, 4))


def mat_cayir():
    n = ML.N('d_cayir')
    p = n.pos()
    b, f = n.noise(p, .04, 6, .6), n.noise(p, 1.2, 6, .6)
    c = n.mix(n.rng(b, .3, .7), (.040, .075, .012), (.11, .12, .025))
    c = n.mix(1., c, n.mix(f, (.7, .7, .7), (1.3, 1.3, 1.3)), 'MULTIPLY')
    n.surf(c, .9, 0., n.bump(f, .4, .05), snow=0.)
    return n.m


obj(DG.grid_mesh('cayir', cx, cx + MY, cayir_h(CX, CY), (0 * CX, 0 * CX, 0 * CX), mat_cayir()), 'cayir')


def mat_cim():
    n = ML.N('d_cim')
    z = n.sep(n.attr('rest'))[2]
    rnd = n.n('ShaderNodeObjectInfo').outputs['Random']
    k = n.rng(z, .0, .55)
    c = n.mix(k, (.020, .050, .008), n.mix(rnd, (.30, .30, .07), (.40, .26, .08)))
    c = n.mix(n.rng(n.noise(n.pos(), .3, 3), .45, .62), c, (.36, .32, .10))
    df, tl, mx, o = n.n('ShaderNodeBsdfPrincipled'), n.n('ShaderNodeBsdfTranslucent'), n.n('ShaderNodeMixShader'), n.n('ShaderNodeOutputMaterial')
    n.set(df.inputs['Base Color'], c)
    df.inputs['Roughness'].default_value = .55
    n.set(tl.inputs[0], n.mix(1., c, (1.4, 1.5, .8), 'MULTIPLY'))
    mx.inputs[0].default_value = .35
    n.t.links.new(df.outputs[0], mx.inputs[1])
    n.t.links.new(tl.outputs[0], mx.inputs[2])
    n.t.links.new(mx.outputs[0], o.inputs[0])
    return n.m


def mat_cicek():
    n = ML.N('d_cicek')
    rnd = n.n('ShaderNodeObjectInfo').outputs['Random']
    pr = n.n('ShaderNodeAttribute', attribute_type='GEOMETRY')
    c = n.mix(n.rng(n.noise(n.pos(), 2.1, 2), .45, .55), (.85, .82, .70), (.95, .62, .08))
    n.surf(c, .6, 0., snow=0., sss=.3)
    return n.m


GM, FL = mat_cim(), mat_cicek()
NCF = 8              # rüzgâr evresi


def cim_tile(seed, ph, size=2.4, n_=1500):
    r = np.random.default_rng(seed)
    p = r.uniform(-size, size, (n_, 2))
    h = r.uniform(.22, .62, n_) * (1 + .35 * np.sin(p[:, 0] * 1.7 + seed))
    a = r.uniform(0, TAU, n_)
    w = r.uniform(.006, .011, n_)
    s = np.stack([np.cos(a), np.sin(a), 0 * a], -1) * w[:, None]
    bend = r.uniform(.15, .55, n_)
    wv = .16 + .10 * np.sin(ph * TAU + p[:, 0] * .9 + p[:, 1] * .5)                 # rüzgâr +x yönüne yatırır
    lean = np.stack([np.cos(a) * bend * .3 + wv, np.sin(a) * bend * .3, 0 * a], -1) * h[:, None]
    b = np.c_[p, np.full(n_, -.04)]
    up = np.array((0, 0, 1.))
    P = [b - s, b + s]
    for u in (.35, .7, 1.):
        q = b + lean * u ** 1.8 + up * (h * u * (1 - .25 * u * u * (wv + bend * .3)))[:, None]
        if u < 1:
            P += [q + s * (1 - u * .7), q - s * (1 - u * .7)]
        else:
            P.append(q)
    v = np.stack([P[0], P[1], P[2], P[3], P[4], P[5], P[6]], 1).reshape(-1, 3)
    i = np.arange(n_)[:, None] * 7
    f = np.concatenate([i + np.array([[0, 1, 2, 3]]), i + np.array([[3, 2, 4, 5]]), i + np.array([[5, 4, 6, 5]])])
    # çiçekler: küçük beyaz/sarı başlar
    nf = n_ // 40
    pf = r.uniform(-size, size, (nf, 2))
    hf = r.uniform(.3, .55, nf)
    fv, ff = [], []
    for j in range(nf):
        c = v3(pf[j, 0] + .03 + .16 * np.sin(ph * TAU + pf[j, 0] * .9) * hf[j], pf[j, 1], hf[j])
        k = len(v) + len(fv)
        for an in range(5):
            t = an / 5 * TAU
            fv += [c, c + v3(math.cos(t) * .035, math.sin(t) * .035, .006), c + v3(math.cos(t + .6) * .035, math.sin(t + .6) * .035, .006)]
            ff.append((k + an * 3, k + an * 3 + 1, k + an * 3 + 2, k + an * 3))
    V = np.r_[v, np.array(fv)]
    F = np.r_[f, np.array(ff)]
    Mi = np.r_[np.zeros(len(f)), np.ones(len(ff))]
    return ML.to_mesh(f'cim{seed}_{ph}', V, F, Mi, [GM, FL], rest=V, smooth=True, sharp=0)


CIM = [[cim_tile(s, k / NCF) for k in range(NCF)] for s in range(3)]
cimler = []
for i in np.arange(-34, 34.1, 4.6):
    for j in np.arange(-26, 70.1, 4.6):
        x, y = i + r_.uniform(-1, 1), MY + j + r_.uniform(-1, 1)
        o = obj(CIM[len(cimler) % 3][0], 'cayir', (x, y, float(cayir_h(x, y))), r_.uniform(-.3, .3), (1., 1., r_.uniform(.85, 1.2)))
        cimler.append((o, len(cimler) % 3, r_.random()))
for i in range(120):                 # uzakta ağaç sırası
    a = r_.uniform(-.9, .9) + math.pi / 2
    rr = r_.uniform(120, 220)
    x, y = math.cos(a) * rr, MY + math.sin(a) * rr
    obj(cams[i % 4], 'cayir', (x, y, float(cayir_h(x, y)) - .4), r_.uniform(0, TAU), r_.uniform(.8, 1.4))
print('çayır', len(cimler), 'karo', round(time.time() - t_start), 'sn', flush=True)

# ================================================================ askerler
CLIP = ['idle', 'walk', 'run', 'attack', 'slash', 'block', 'cheer', 'shoot', 'death', 'death2']
KINDS = ['knight', 'arms', 'spear', 'archer', 'banner', 'torch']
CI = {c: i for i, c in enumerate(CLIP)}
KI = {k: i for i, k in enumerate(KINDS)}
BODY = {kd: A.human(kd) for kd in KINDS}
BIN = {c: 16 for c in CLIP}
BIN.update(idle=12, attack=22, slash=22, block=10, death=24, death2=24)
MESHC = {}


def phase(c, i):
    nm = CLIP[c]
    return i / BIN[nm] if nm in A.LOOPS else i / (BIN[nm] - 1)


def cmesh(kd, c, i):
    key = (kd, c, i)
    if key not in MESHC:
        b = BODY[KINDS[kd]]
        V = A.skin(b, A.CLIPS[CLIP[c]](phase(c, i), KINDS[kd]))
        MESHC[key] = ML.to_mesh(f'a{kd}_{c}_{i}', V, b['F'], b['M'], m_as, b['V'], b['UV'])
    return MESHC[key]


# Birlik: tür, renk, zaman çizelgesi. Her birlik t (olay saati) → (konum, yön, klip, faz)
UN = []


def unit(kind, col, fn, t0=-1e9, t1=1e9):
    UN.append(dict(kind=KI[kind], col=col, fn=fn, t0=t0, t1=t1))


def yurur(x0, y0, v=1.05, ph=0.):
    def f(st):
        y = y0 + v * st
        return v3(YOL(y) + x0, y, 0), -math.atan2(YOL(y + .5) - YOL(y - .5), 1.), 'walk', (st * v / 1.44 + ph) % 1
    return f


# ---- 1. bölüm: meşaleli kol yürüyüşü (kahraman en arkada)
HY0 = -9.0
for i in range(30):
    row, col = i // 3, i % 3
    kd = 'torch' if (i % 7 == 2 or i == 1) else ('spear' if col != 1 else ('arms' if i % 2 else 'knight'))
    unit(kd, KC[0], yurur((col - 1) * 1.25 + r_.normal(0, .12), HY0 + 3.0 + row * 1.55 + r_.normal(0, .15), 1.05, r_.random()), -1e9, S(Z.GECIS))

# ---- 4-6. bölüm: savaş. Kahramanın yolu
HIT_S = S(Z.ISABET)
HP0 = v3(YOL(HY0 + 1.05 * HIT_S) + .0, HY0 + 1.05 * HIT_S, 0)          # okun vurduğu yer
YAW0 = -math.atan2(YOL(HP0[1] + .5) - YOL(HP0[1] - .5), 1.)


def hero_root(st):
    """Savaşta ileri yarıp geçer"""
    s0 = S(Z.SAVAS - BAR)
    u = max(st - s0, 0)
    y = HP0[1] + 1.0 * u
    x = YOL(y) + .6 * math.sin(u * .7)
    return v3(x, y, 0)


rk = np.random.default_rng(21)
ENC = []            # kahramanın düşmanları: (darbe sim sn, yön açısı)
for k, d_ in enumerate(Z.DARBE):
    sk = S(d_)
    a = [.0, 1.2, -1.0, 2.4, -2.1, .5, -.6, 3.0, 1.7, -1.6, .2, 2.7, -2.6, .9][k]
    ENC.append((sk, a + rk.normal(0, .12), 'attack' if k % 2 == 0 else 'slash'))


def dusman(k):
    sk, a, _ = ENC[k]
    def f(st):
        hp = hero_root(sk)
        d = v3(math.sin(a), math.cos(a), 0)              # kahramanın çevresinde, bu yönden gelir
        p_end = hp + d * 1.45
        if st < sk - .55:
            u = sk - .55 - st
            p = p_end + d * min(u * 4.5, 22)
            return p, math.atan2(-(-d[0]), -d[1]) + 0, 'run', (st * 1.6) % 1
        yaw = math.atan2(d[0], -d[1])
        if st < sk:
            return p_end, yaw, 'attack', .5 * (st - sk + .55) / .55
        u = (st - sk) / 1.25
        return p_end + d * .25 * min(u * 3, 1), yaw, 'death' if k % 3 else 'death2', min(u, 1.)
    return f


for k in range(len(ENC)):
    unit(['arms', 'spear', 'knight', 'arms'][k % 4], KIRMIZI, dusman(k), S(Z.SAVAS - 2.6), 1e9)


# ---- arka planda kapışan çiftler, yerde cesetler, savaş sonu sevinç
def cift(p, a, ph, sid, dies=None):
    def f(st):
        if dies is not None and st > dies:
            u = min((st - dies) / 1.25, 1.)
            return p, a, 'death' if sid else 'death2', u
        c = ['attack', 'block', 'slash', 'attack'][int(st / .9 + ph * 4) % 4]
        return p, a, c, (st / .9 + ph) % 1
    return f


rb = np.random.default_rng(31)
SON_S = S(Z.SAVAS_SON)
for i in range(46):
    rr, an = rb.uniform(5, 34), rb.uniform(0, TAU)
    yc = HP0[1] + 10 + rb.uniform(-12, 22)
    xc = YOL(yc) + rb.uniform(-9, 9)
    if abs(xc - YOL(yc)) < 2.2:
        xc += 3 * np.sign(xc - YOL(yc) + .01)
    a = rb.uniform(0, TAU)
    d = v3(math.sin(a), math.cos(a), 0) * .78
    p = v3(xc, yc, 0)
    ph = rb.random()
    kill_r = S(Z.DARBE[rb.integers(len(Z.DARBE))]) if rb.random() < .55 else None          # kırmızılar ölür
    kill_b = S(Z.DARBE[rb.integers(len(Z.DARBE))]) + .2 if (kill_r is None and rb.random() < .3) else None
    unit(['arms', 'spear', 'knight'][i % 3], KC[0], cift(p - d, a, ph, 0, kill_b), S(Z.UYAN), 1e9)
    unit(['arms', 'spear', 'arms'][i % 3], KIRMIZI, cift(p + d, a + math.pi, ph + .5, 1, kill_r if kill_r is not None else (SON_S - rb.uniform(.2, 1.5) if rb.random() < .6 else None)), S(Z.UYAN), 1e9)


def ceset(p, a, kd_clip):
    return lambda st: (p, a, kd_clip, 1.)


for i in range(70):
    y = HP0[1] + rb.uniform(-6, 40)
    x = YOL(y) + rb.uniform(-12, 12)
    if np.hypot(x - HP0[0], y - HP0[1]) < 3:
        continue
    unit(['arms', 'spear', 'knight', 'archer'][i % 4], KC[0] if i % 3 == 0 else KIRMIZI, ceset(v3(x, y, 0), rb.uniform(0, TAU), 'death' if i % 2 else 'death2'), S(Z.UYAN), 1e9)
# zafer: kahramanın arkasında sevinen mavi askerler
for i in range(22):
    an = rb.uniform(-1.3, 1.3) + math.pi
    rr = rb.uniform(6, 16)
    def sev(st, an=an, rr=rr, ph=rb.random()):
        hp = hero_root(SON_S)
        p = hp + v3(math.sin(an), math.cos(an), 0) * rr
        yaw = math.atan2(-(hp - p)[0], (hp - p)[1])
        return p, yaw, 'cheer', (st * 1.1 + ph) % 1
    unit(['arms', 'spear', 'knight', 'banner'][i % 4], KC[0], sev, SON_S - .1, 1e9)
NU = len(UN)
units = []
for i, u in enumerate(UN):
    o = bpy.data.objects.new('u', cmesh(u['kind'], 0, 0))
    o.color = u['col']
    o.scale = (1.0 + .04 * math.sin(i * 12.9),) * 3
    coll('asker').objects.link(o)
    units.append(o)
torchers = [i for i, u in enumerate(UN) if KINDS[u['kind']] == 'torch']
print('birlik', NU, round(time.time() - t_start), 'sn', flush=True)


def ustate(st):
    """Tüm birlikler: konum, yön, klip no, faz, görünür"""
    P, Yw, Cl, Ph, Vs = np.zeros((NU, 3)), np.zeros(NU), np.zeros(NU, int), np.zeros(NU), np.zeros(NU, bool)
    for i, u in enumerate(UN):
        if not u['t0'] <= st < u['t1']:
            continue
        p, y, c, ph = u['fn'](st)
        P[i], Yw[i], Cl[i], Ph[i], Vs[i] = p, y, CI[c], ph, True
    P[:, 2] = H(P[:, 0], P[:, 1])
    return P, Yw, Cl, Ph, Vs


# ================================================================ kahraman
KB = A.human('knight')
wr_ = KB['W'][:, A.BI['wrR']] > .99
uz_ = np.linalg.norm(KB['V'] - np.array(A.REST['wrR']) - (0, 0, -.05), axis=1) > .13
F_kilicsiz = ~(wr_[KB['F']].all(1) & uz_[KB['F']].any(1))
kh_me = ML.to_mesh('kahraman', KB['V'], KB['F'], KB['M'], m_as, KB['V'], KB['UV'])
kh_me2 = ML.to_mesh('kahraman_k', KB['V'], KB['F'][F_kilicsiz], KB['M'][F_kilicsiz], m_as, KB['V'], KB['UV'])
kh = obj(kh_me, 'kahraman', color=MAVI)
kh.rotation_mode = 'XYZ'
# kılıç: ayrı nesne (çamurda yatar, toprağa saplanır)
sw = A.Mesh()
g = np.array((0, 0, 0.))
sw.tube(g + (0, -.11, 0), g + (0, .07, 0), .0135, .0135, 'leather', A.W1('root'), seg=10)
sw.ball(g + (0, -.135, 0), (.026, .026, .026), 'brass', A.W1('root'), seg=12, n=7)
sw.tube(g + (0, .078, -.095), g + (0, .078, .095), .010, .010, 'steel', A.W1('root'), seg=8)
t_ = np.array([0, .75, .93, 1.0])
o_ = np.zeros(4)
hw = np.array([.027, .019, .014, .001])
sw.loft(np.stack([o_, .08 + .82 * t_, o_], -1), np.stack([hw * .20, o_, o_], -1), np.stack([o_, o_, hw], -1), 'steel', A.W1('root'), seg=8, power=1.4)
sw = sw.done()
kilic = obj(ML.to_mesh('kilic', sw['V'], sw['F'], sw['M'], m_as, sw['V'], sw['UV']), 'kahraman', color=MAVI)
kilic.rotation_mode = 'QUATERNION'


# ok: tam ve kırık
def ok_mesh(L, kirik=False):
    m = A.Mesh()
    w = A.W1('root')
    m.tube((0, -L, 0), (0, 0, 0), .0055, .0055, 'wood', w, seg=7)
    if not kirik:
        for q in range(3):
            an = q * TAU / 3
            c, s = math.cos(an), math.sin(an)
            P = np.array([[[c * r, y, s * r] for r in (.006, .034)] for y in (-L + .02, -L + .20)])
            P[1, 1] += (0, .05, 0)
            m.sheet(P, 'linen', w)
        m.loft(np.array([(0, .0, 0), (0, .05, 0), (0, .09, 0)]), np.array([(.012, 0, 0), (.009, 0, 0), (.0005, 0, 0)]), np.array([(0, 0, .004), (0, 0, .003), (0, 0, .0005)]), 'steel', w, seg=6)
    else:
        for q in range(6):          # kıymıklı kırık uç
            an = q * TAU / 6
            m.tube((math.cos(an) * .003, -L, math.sin(an) * .003), (math.cos(an) * .005, -L - .035 - .02 * (q % 2), math.sin(an) * .005), .0022, .0004, 'wood', w, seg=4)
    d = m.done()
    return ML.to_mesh('ok_k' if kirik else 'ok', d['V'], d['F'], d['M'], m_as, d['V'], d['UV'])


ok_tam, ok_kir = ok_mesh(.78), ok_mesh(.20, True)
ok_o = obj(ok_tam, 'kahraman')
ok_o.rotation_mode = 'QUATERNION'
OKY = v3(-.55, .78, .30)
OKY /= np.linalg.norm(OKY)          # göğüs yerelinde okun dışarı bakan ekseni (geldiği yön)
OKP = v3(.045, .150, 1.335)         # göğüste saplandığı nokta (dinlenme duruşu)
OK_KAYNAK = HP0 + v3(-30, 26, 13)


def pose_walk(st):
    P = A.c_walk((st * 1.05 / 1.44) % 1, 'knight')
    b = math.sin(st * 1.3)
    P['head'] = (P['head'][0] - .05, 0, .55 * math.sin(st * .9) * (1 - float(ss(S(3.9), S(4.25), st))) - .75 * float(ss(S(4.15), S(4.45), st)))
    P['spine'] = (P['spine'][0] - .06, 0, P['spine'][2])
    A.arm(P, 'R', .55 + .05 * b, .25, el=1.15, wr=.25)          # kılıç elde, tetikte
    A.arm(P, 'L', .70, .22, z=-.35, el=1.15)
    return P


DEAD = A.c_death(1., 'knight')


def pose_hero(t):
    """film sn → (kök konumu, yön, duruş, kılıç elde mi, ok durumu)"""
    st = S(t)
    if t < Z.ISABET:
        y = HY0 + 1.05 * st
        return v3(YOL(y), y, 0), -math.atan2(YOL(y + .5) - YOL(y - .5), 1.), pose_walk(st), True, 'ucus'
    if t < Z.UYAN:
        u = (st - HIT_S) / (S(Z.DUSUS) - HIT_S) * .78
        P = A.c_death(min(u, 1.), 'knight') if u < 1 else DEAD
        if u >= 1:              # yerde: göğüs inip kalkar, el titrer
            P = A.Pose(P)
        return HP0, YAW0, P, False, 'tam' if t < Z.POV else 'kirik'
    if t < Z.SAVAS:
        # bak → kavra → doğrul → kükre
        bak = A.Pose(DEAD, head=(DEAD['head'][0] - .55, DEAD['head'][1], .1), chest=(DEAD['chest'][0] - .25, 0, 0))
        kav = A.Pose(bak)
        A.arm(kav, 'R', .9, .95, el=.4, wr=.1)
        otur = A.Pose(spine=(-.45, 0, 0), chest=(-.2, 0, 0), head=(.1, 0, 0))
        otur['@root'] = (0, -.75, -.55)
        otur['root'] = (.25, 0, 0)
        A.arm(otur, 'R', .5, .5, el=.6)
        A.arm(otur, 'L', .3, .3, el=.4)
        for s in 'RL':
            otur['hip' + s], otur['kn' + s] = (1.2, 0, 0), (-1.0, 0, 0)
        diz = A.Pose(spine=(-.35, 0, .1), chest=(-.15, 0, .1), head=(.25, 0, 0), capeU=(.3, 0, 0))
        A.legs(diz, (.35, 0, 0, .14), (-.30, .02, -.6, .16), .55)
        A.arm(diz, 'R', .6, .35, el=.8, wr=.3)
        A.arm(diz, 'L', .4, .3, z=-.2, el=.9)
        kuk = A.Pose(spine=(.22, 0, 0), chest=(.28, 0, 0), head=(.55, 0, 0), capeU=(-.25, 0, 0), capeL=(-.35, 0, 0))
        A.legs(kuk, (.22, 0, 0, .19), (-.25, 0, 0, .20), .92)
        A.arm(kuk, 'R', 2.6, .35, el=.25, wr=.1)
        A.arm(kuk, 'L', .7, 1.25, el=.35)
        gar = A._guard('knight')
        P = A.keys(t, (Z.UYAN, DEAD), (Z.BAKAR, bak), (Z.KAVRAR - .1, bak), (Z.KAVRAR + .3, kav), (16.7, otur), (17.25, diz), (Z.KUKRE, kuk), (18.35, kuk), (Z.SAVAS, gar))
        return HP0, YAW0, P, t > Z.KAVRAR + .25, 'kirik'
    if t < Z.SAVAS_SON + .3:
        p = hero_root(st)
        # sıradaki düşmana dön, darbede vur
        k = min(range(len(ENC)), key=lambda j: abs(ENC[j][0] - st) if ENC[j][0] + .4 > st else 99)
        sk, a, clip = ENC[k]
        yaw = math.atan2(-math.sin(a), math.cos(a))
        u = (st - sk) / .62 + .5
        if 0 <= u <= 1:
            P = A.CLIPS[clip](u, 'knight')
        else:
            P = A._guard('knight')
            b = math.sin(st * 9)
            P['spine'] = (P['spine'][0] + .03 * b, 0, P['spine'][2])
        # önceki düşmandan bu düşmana dönüş yumuşak
        if k > 0:
            a0 = ENC[k - 1][1]
            y0 = math.atan2(-math.sin(a0), math.cos(a0))
            w = float(ss(ENC[k - 1][0] + .15, sk - .35, st))
            yaw = y0 + ((yaw - y0 + math.pi) % TAU - math.pi) * w
        return p, yaw, P, True, 'kirik'
    # veda: yorgun dur → kılıç düşer → diz → yüzüstü
    p = hero_root(SON_S)
    a = ENC[-1][1]
    yaw = math.atan2(-math.sin(a), math.cos(a))
    b = math.sin(t * 3.2)
    yor = A.Pose(spine=(-.16 - .03 * b, 0, 0), chest=(-.18 - .04 * b, 0, .05), head=(-.38, 0, .05), capeU=(.12, 0, 0), capeL=(.10, 0, 0))
    A.legs(yor, (.18, 0, 0, .18), (-.16, 0, 0, .19), .90 + .008 * b)
    A.arm(yor, 'R', .12, .12, el=.25, wr=.1)
    A.arm(yor, 'L', .05, .15, el=.2)
    gev = A.Pose(yor)
    A.arm(gev, 'R', .02, .05, el=.1, wr=-.3)
    st2 = A.c_death2(min(max((t - Z.DIZ) / (Z.YIGILIR + .5 - Z.DIZ), 0), 1), 'knight')
    P = A.keys(t, (Z.SAVAS_SON, A._guard('knight')), (Z.SAVAS_SON + .6, yor), (Z.DUSER_KILIC, yor), (Z.DUSER_KILIC + .25, gev), (Z.DIZ, gev))
    if t > Z.DIZ:
        P = gev.mix(st2, float(ss(Z.DIZ, Z.DIZ + .3, t)))
    return p, yaw, P, t < Z.DUSER_KILIC, 'kirik'


# ---- yere düşen kahramana eğilen yoldaşlar
YOLDAS = []
for j, (kd, a, r_d) in enumerate((('arms', .4, .95), ('spear', 2.0, 1.05), ('knight', -1.0, 1.0), ('torch', 3.0, 1.15))):
    b = A.human(kd)
    me = ML.to_mesh(f'yoldas{j}', b['V'], b['F'], b['M'], m_as, b['V'], b['UV'])
    o = obj(me, 'kahraman', color=KC[0])
    YOLDAS.append((o, b, kd, a, r_d, j))


def place_yoldas(t):
    on = Z.POV - .5 <= t < Z.GECIS
    hd, _ = bone(DEAD, 'chest', HP0, YAW0, (0, 0, .2))
    for o, b, kd, a, r_d, j in YOLDAS:
        o.hide_render = not on
        if not on:
            continue
        g = float(ss(Z.POV - .5, Z.POV + .6 + .25 * j, t))
        sw_ = .04 * math.sin(t * 1.7 + j)
        P = A.Pose(spine=(-.55 * g + sw_, 0, .1 * math.sin(j)), chest=(-.40 * g, 0, 0), head=(-.55 * g, 0, .15 * math.sin(j * 2.1)))
        A.legs(P, (.15, 0, 0, .15), (-.20, 0, 0, .16), .93 - .12 * g)
        A.arm(P, 'R', .5 + .3 * g, .25, el=.9, wr=.2)
        A.arm(P, 'L', .3 + .7 * g * (j % 2), .3, z=-.3, el=.6)
        V = A.skin(b, P)
        o.data.vertices.foreach_set('co', V.astype(np.float32).ravel())
        o.data.update()
        p = hd + v3(math.cos(a + YAW0), math.sin(a + YAW0), 0) * r_d
        p[2] = gz(p)
        o.location = p
        d = hd - p
        o.rotation_euler = (0, 0, math.atan2(-d[0], d[1]))


# ================================================================ sevgili (rüya)
def kiz_eli(m, wr, s, q, kivrim=.35):
    """İnce, gerçekçi el: avuç, dört parmak (üç boğum), başparmak. Kol aşağıda: parmaklar -z, avuç içe (-q x)"""
    w = A.W1('wr' + s)
    m.ball(wr + (0, .002, -.050), (.013, .036, .046), 'skin', w, seg=14, n=9)
    m.ball(wr + (0, .000, -.012), (.018, .026, .022), 'skin', w, seg=12, n=7)            # bilek
    for i in range(4):
        y = .025 - .0165 * i
        p = wr + np.array((0., y, -.088 + .006 * abs(i - 1.2)))
        L = np.array((.030, .021, .017)) * (.92, 1.0, .97, .80)[i]
        ang = 0.
        for j in range(3):
            ang += kivrim * (.6 if j == 0 else 1.) + .05 * i
            d = np.array((-q * math.sin(ang), -.04 * (i - 1.5) * .3, -math.cos(ang)))
            d /= np.linalg.norm(d)
            e = p + d * L[j]
            r0 = (.0072, .0064, .0056)[j] * (1.0 if i < 3 else .85)
            m.tube(p, e, r0, r0 * .92, 'skin', w, seg=9)
            m.ball(e, (r0 * .93,) * 3, 'skin', w, seg=8, n=5)
            p = e
    p = wr + np.array((-q * .010, .030, -.035))
    for j, L in enumerate((.026, .022)):
        d = np.array((-q * (.55 + .3 * kivrim), .45, -.75))
        d /= np.linalg.norm(d)
        e = p + d * L
        m.tube(p, e, .0090 - .0012 * j, .0080 - .0012 * j, 'skin', w, seg=9)
        m.ball(e, (.0078 - .0012 * j,) * 3, 'skin', w, seg=8, n=5)
        p = e


def kadin():
    m = A.Mesh()
    w_t = lambda z: A.mixw(('pelvis', 1 - ss(1.0, 1.10, z)), ('spine', ss(1.0, 1.10, z) * (1 - ss(1.18, 1.30, z))), ('chest', ss(1.18, 1.30, z)))
    # ---- korsaj: ince bel, yumuşak omuz, kare yaka (boyun ve köprücük teni görünür)
    z = np.array([.98, 1.04, 1.10, 1.16, 1.22, 1.28, 1.33, 1.38, 1.42])
    rx = np.array([.150, .132, .118, .120, .135, .148, .150, .150, .140])
    ry = np.array([.108, .094, .086, .092, .110, .118, .110, .098, .088])
    m.rings(z, rx, ry, 'linen', w_t(z), seg=30, power=2.1)
    m.ball((-.048, .062, 1.31), (.062, .052, .060), 'linen', A.W1('chest'), seg=14, n=8)
    m.ball((.048, .062, 1.31), (.062, .052, .060), 'linen', A.W1('chest'), seg=14, n=8)
    zs = np.array([1.40, 1.44, 1.48, 1.51, 1.53])                 # açık yaka: ten
    m.rings(zs, np.array([.138, .125, .098, .068, .050]), np.array([.086, .080, .070, .056, .048]), 'skin', w_t(zs), seg=26, power=2.0)
    # mavi kuşak: onun renginde, uçları dalgalanır
    m.rings([1.06, 1.085, 1.11], [.137, .132, .126], [.098, .094, .090], 'cloth', w_t(np.array([1.06, 1.085, 1.11])), seg=30, power=2.1)
    for q in (-1, 1):
        n_ = 9
        tt = np.linspace(0, 1, n_)[:, None]
        uu = np.array([[-1., 1.]])
        P = np.stack([q * .03 + q * .02 * tt + .012 * uu, -.098 - .02 * tt + 0 * uu, 1.085 - .42 * tt + 0 * uu], -1)
        P[..., 1] -= .03 * np.sin(tt * 4 + q) * tt
        tw = np.repeat(tt, 2, 1).ravel()
        m.sheet(P, 'cloth', A.mixw(('pelvis', 1 - ss(.1, .4, tw)), ('capeU', ss(.1, .4, tw) * (1 - ss(.5, .9, tw))), ('capeL', ss(.5, .9, tw))), thick=.002)
    # ---- uzun, dökümlü etek
    zz = np.r_[np.linspace(1.04, .98, 3), np.linspace(.94, .05, 16)]
    k = np.clip((1.0 - zz) / .93, 0, 1)
    rxx, ryy = .150 + .20 * k ** 1.1, .110 + .19 * k ** 1.1
    seg = 56
    a = np.arange(seg) / seg * TAU
    fold = 1 + (k[:, None] ** .7) * (.075 * np.sin(a * 13 + .6) + .05 * np.sin(a * 7 + 2.1) + .02 * np.sin(a * 23))
    P = np.stack([rxx[:, None] * np.cos(a) * fold, ryy[:, None] * np.sin(a) * fold - .05 * k[:, None] ** 2 * (np.sin(a) < 0), np.repeat(zz[:, None], seg, 1)], -1)
    P[..., 2] += (k[:, None] ** 2) * .025 * np.sin(a * 7)
    sR = ss(-.5, .5, np.cos(a))[None] * np.ones_like(P[..., 0])
    kk = np.repeat(ss(.98, .62, zz)[:, None] * .78, seg, 1).ravel()
    zt = np.repeat(zz[:, None], seg, 1).ravel()
    bz = np.repeat(ss(.55, .15, zz)[:, None], seg, 1).ravel()
    wl = A.mixw(('hipR', sR.ravel() * (1 - bz)), ('hipL', (1 - sR.ravel()) * (1 - bz)), ('knR', sR.ravel() * bz), ('knL', (1 - sR.ravel()) * bz))
    wb = w_t(zt) * (1 - kk[:, None]) + wl * kk[:, None] * .75 + A.mixw(('pelvis', np.ones(len(zt)))) * kk[:, None] * .25
    ix = np.arange(len(zz) * seg).reshape(len(zz), seg)
    f = np.stack([ix[:-1], ix[1:], np.roll(ix, -1, 1)[1:], np.roll(ix, -1, 1)[:-1]], -1).reshape(-1, 4)
    m.add(P.reshape(-1, 3), f, 'linen', wb)
    # ---- kollar: ince, ten; dirsekten bileğe yaka gibi geniş kol ağzı
    for s, q in (('R', 1), ('L', -1)):
        J = lambda b: np.array(A.REST[b + s])
        sh, el, wr = J('sh') + (-q * .025, 0, -.01), J('el'), J('wr')
        A.limb(m, sh, el, wr + (0, 0, .012), .043, .034, .024, 'skin', ('sh' + s, 'el' + s), swell=.5, mid=.25, seg=16)
        m.ball(sh + (q * .004, 0, .005), (.050, .048, .050), 'linen', A.W1('sh' + s), seg=14, n=8, lo=-.1)
        t_ = np.linspace(0, 1, 6)
        t_ = t_ * .55
        m.rings(sh[2] - .02 - (sh[2] - el[2] - .02) * t_, .047 - .006 * t_, .045 - .006 * t_, 'linen', A.mixw(('sh' + s, 1 - t_ * .5), ('el' + s, t_ * .5)), cx=sh[0] + (el[0] - sh[0]) * t_, cy=sh[1] + (el[1] - sh[1]) * t_, seg=16)
        kiz_eli(m, wr, s, q)
        an = J('an')
        m.ball(an + (0, .045, .02), (.030, .080, .028), 'leather', A.W1('an' + s), seg=12, n=7)
    # ---- boyun, baş, yüz
    H = A.W1('head')
    m.rings([1.50, 1.55, 1.60], [.036, .034, .036], [.038, .036, .040], 'skin', A.mixw(('chest', np.array([1, .3, 0])), ('head', np.array([0, .7, 1]))), seg=16)
    m.ball((0, .008, 1.668), (.069, .083, .100), 'skin', H, seg=24, n=14)
    m.ball((0, .050, 1.603), (.040, .038, .032), 'skin', H, seg=14, n=8)               # çene
    m.ball((0, .084, 1.664), (.009, .014, .021), 'skin', H, seg=10, n=6)               # burun
    m.ball((0, .090, 1.648), (.011, .008, .007), 'skin', H, seg=8, n=5)
    for q in (-1, 1):
        m.ball((q * .027, .070, 1.683), (.0135, .007, .0085), 'mail', H, seg=10, n=6)        # göz akı
        m.ball((q * .027, .0755, 1.683), (.0065, .003, .0065), 'dark', H, seg=8, n=5)      # iris
        m.box((q * .028, .077, 1.6955), (.0145, .004, .0018), 'hide', H, R=A.eul(0, q * .12, 0))       # kirpik
        m.box((q * .030, .080, 1.711), (.016, .004, .0028), 'hide', H, R=A.eul(0, q * -.18, 0))       # kaş
        m.ball((q * .046, .066, 1.648), (.017, .009, .013), 'skin', H, seg=8, n=5)          # elmacık
        m.ball((q * .071, .000, 1.668), (.010, .018, .024), 'skin', H, seg=8, n=5)          # kulak
    m.ball((0, .080, 1.626), (.0175, .0075, .0048), 'brass', H, seg=10, n=6)            # üst dudak
    m.ball((0, .078, 1.617), (.0155, .0072, .0050), 'brass', H, seg=10, n=6)            # alt dudak
    for q in (-1, 1):
        m.ball((q * .017, .074, 1.625), (.005, .004, .003), 'brass', H, seg=6, n=4)       # gülümseyen köşeler
    # ---- saç: başı saran kabuk + yüzü çerçeveleyen tutamlar + sırta dökülen dalgalı uzun saç (rüzgârla savrulur)
    m.ball((0, -.006, 1.695), (.080, .092, .098), 'hide', H, seg=24, n=14, lo=-.15)
    m.ball((0, .040, 1.745), (.070, .058, .030), 'hide', H, seg=16, n=7)
    rr = np.random.default_rng(12)
    for i in range(26):
        u = (i / 25) * 2 - 1
        an = u * 1.9
        c0 = np.array((math.sin(an) * .082, -math.cos(an) * .080 + .01, 1.70 + .02 * math.cos(an)))
        L = .52 + .12 * (1 - abs(u)) + rr.uniform(-.05, .05)
        n_ = 10
        tt = np.linspace(0, 1, n_)
        ctr = c0[None] + np.stack([math.sin(an) * .03 * tt + .012 * np.sin(tt * 9 + i), -.06 * tt ** .6 - .02 * np.sin(tt * 6 + i * .7), -L * tt], -1)
        wdt = .030 * (1 - .55 * tt) + .004
        side_ = np.array((math.cos(an), math.sin(an), 0.))
        P = np.stack([ctr - side_ * wdt[:, None], ctr + side_ * wdt[:, None]], 1)
        tw = np.repeat(tt, 2)
        m.sheet(P, 'hide', A.mixw(('head', 1 - ss(.10, .35, tw)), ('capeU', ss(.10, .35, tw) * (1 - ss(.45, .85, tw))), ('capeL', ss(.45, .85, tw))), thick=.006)
    for q in (-1, 1):
        for j in range(3):
            c0 = np.array((q * (.068 + .006 * j), .045 - .012 * j, 1.735))
            m.tube(c0, c0 + (q * (.012 + .01 * j), -.015 * j, -.20 + .03 * j), .014, .004, 'hide', A.mixw(('head', 1.)), seg=7)
    # ---- kır çiçeklerinden taç
    for i in range(18):
        an = i / 18 * TAU
        c = np.array((math.sin(an) * .086, math.cos(an) * .094 + .002, 1.735 + .012 * math.cos(an)))
        m.ball(c, (.011, .011, .007), 'mail' if i % 3 else 'fur', H, seg=8, n=5)
        if i % 2 == 0:
            m.ball(c + (0, 0, .004), (.004, .004, .004), 'fur', H, seg=6, n=4)
        m.ball(c * (1, 1, 1) + (math.sin(an + .17) * .004, 0, -.003), (.006, .009, .003), 'wood', H, seg=6, n=4)
    return m.done()


def mat_ten():
    n = ML.N('kiz_ten')
    p = n.attr('rest')
    c = n.mix(n.rng(n.noise(p, 30, 4), .4, .65), (.70, .46, .36), (.78, .54, .43))
    yan = n.rng(n.sep(p)[2], 1.62, 1.66)
    c = n.mix(n.math('MULTIPLY', n.rng(n.noise(p, 6, 2), .45, .6), .25), c, (.80, .42, .38))
    bs = n.surf(c, .48, 0., n.bump(n.noise(p, 180, 3), .15, .0006), snow=0., spec=.45, sss=.35)
    bs.inputs['Subsurface Radius'].default_value = (1.0, .35, .18)
    bs.inputs['Subsurface Scale'].default_value = .006
    return n.m


def mat_elbise():
    n = ML.N('kiz_elbise')
    p = n.attr('rest')
    c = n.mix(n.rng(n.noise(p, 6, 5), .35, .7), (.74, .66, .54), (.86, .80, .68))
    dok = n.n('ShaderNodeTexWave', wave_type='BANDS')
    n.set(dok.inputs['Vector'], p)
    dok.inputs['Scale'].default_value = 900.
    c = n.mix(n.math('MULTIPLY', dok.outputs[1], .12), c, (.60, .54, .44))
    ns = n.bump(n.math('ADD', n.noise(p, 25, 4), n.math('MULTIPLY', dok.outputs[1], .3)), .25, .002)
    df, tl, mx, o = n.n('ShaderNodeBsdfPrincipled'), n.n('ShaderNodeBsdfTranslucent'), n.n('ShaderNodeMixShader'), n.n('ShaderNodeOutputMaterial')
    n.set(df.inputs['Base Color'], c)
    df.inputs['Roughness'].default_value = .78
    df.inputs['Sheen Weight'].default_value = .8
    df.inputs['Sheen Roughness'].default_value = .4
    n.set(df.inputs['Normal'], ns)
    n.set(tl.inputs[0], n.mix(1., c, (1.0, .75, .5), 'MULTIPLY'))
    mx.inputs[0].default_value = .22                 # güneş kumaştan süzülür
    n.t.links.new(df.outputs[0], mx.inputs[1])
    n.t.links.new(tl.outputs[0], mx.inputs[2])
    n.t.links.new(mx.outputs[0], o.inputs[0])
    return n.m


def mat_sac():
    n = ML.N('kiz_sac')
    p = n.attr('rest')
    tel = n.n('ShaderNodeTexWave', wave_type='BANDS', bands_direction='Z')
    n.set(tel.inputs['Vector'], p)
    tel.inputs['Scale'].default_value = 140.
    tel.inputs['Distortion'].default_value = 6.
    c = n.mix(n.math('MULTIPLY', tel.outputs[1], .7), (.16, .075, .035), (.055, .026, .014))
    c = n.mix(n.rng(n.noise(p, 3, 3), .4, .7), c, n.mix(1., c, (1.6, 1.4, 1.1), 'MULTIPLY'))
    bs = n.n('ShaderNodeBsdfHairPrincipled') if False else n.n('ShaderNodeBsdfPrincipled')
    n.set(bs.inputs['Base Color'], c)
    bs.inputs['Roughness'].default_value = .32
    bs.inputs['Sheen Weight'].default_value = .6
    bs.inputs['Coat Weight'].default_value = .25
    bs.inputs['Coat Roughness'].default_value = .25
    bs.inputs['Anisotropic'].default_value = .7
    n.set(bs.inputs['Normal'], n.bump(tel.outputs[1], .35, .002))
    o = n.n('ShaderNodeOutputMaterial')
    n.t.links.new(bs.outputs[0], o.inputs[0])
    return n.m


def mat_basit(name, col, rough, sheen=0., sss=0., trans=0.):
    n = ML.N(name)
    p = n.attr('rest')
    c = n.mix(n.rng(n.noise(p, 8, 5), .35, .7), tuple(np.array(col) * .8), tuple(col))
    n.surf(c, rough, 0., n.bump(n.noise(p, 60, 3), .2, .002), snow=0., sheen=sheen, sss=sss)
    return n.m


KD = kadin()
km_ = list(m_as)
km_[A.MI['linen']] = mat_elbise()
km_[A.MI['hide']] = mat_sac()
km_[A.MI['skin']] = mat_ten()
km_[A.MI['brass']] = mat_basit('dudak', (.52, .20, .18), .35, sss=.3)
km_[A.MI['cloth']] = mat_basit('kusak', (.05, .14, .42), .55, sheen=.7)
km_[A.MI['mail']] = mat_basit('cicek', (.92, .90, .84), .6, sss=.4)
km_[A.MI['fur']] = mat_basit('cicek_gobek', (.95, .66, .10), .6)
km_[A.MI['wood']] = mat_basit('yaprak', (.10, .22, .05), .6)
km_[A.MI['dark']] = mat_basit('iris', (.06, .035, .02), .15)
kd_me = ML.to_mesh('sevgili', KD['V'], KD['F'], KD['M'], km_, KD['V'], KD['UV'])
kd_o = obj(kd_me, 'cayir', color=(.8, .8, .8, 0))
kd_o.scale = (.94,) * 3
# ---- rüyadaki kahraman: aynı şövalye, çayırda
_kol = (KB['W'][:, A.BI['wrL']] + KB['W'][:, A.BI['elL']] > .6)[KB['F']].all(1)
_sil = F_kilicsiz & ~np.isin(KB['M'], [A.MI['shield'], A.MI['wood']]) & ~(_kol & np.isin(KB['M'], [A.MI['brass'], A.MI['leather']]) & (np.linalg.norm(KB['V'][KB['F'][:, 0]] - np.array(A.REST['wrL']), axis=1) > .12))
_e, _w = np.array(A.REST['elL']), np.array(A.REST['wrL'])
_c = KB['V'][KB['F']].mean(1)
_u = np.clip((_c - _e) @ (_w - _e) / ((_w - _e) @ (_w - _e)), -.2, 1.4)
_dd = np.linalg.norm(_c - (_e + _u[:, None] * (_w - _e)), axis=1)
_sil &= ~((_dd > .085) & (KB['W'][:, A.BI['wrL']] + KB['W'][:, A.BI['elL']] > .5)[KB['F']].any(1))
kh2 = obj(ML.to_mesh('kahraman2', KB['V'], KB['F'][_sil], KB['M'][_sil], m_as, KB['V'], KB['UV']), 'cayir', color=MAVI)
dolgu_l = bpy.data.lights.new('dolgu', 'AREA')
dolgu_l.size, dolgu_l.color = 1.2, (1., .86, .74)
dolgu = bpy.data.objects.new('dolgu', dolgu_l)
dolgu.rotation_mode = 'QUATERNION'
coll('cayir').objects.link(dolgu)
CP0 = v3(0, MY - 4, 0)              # elin tutulduğu yer (çayır)
CPG = v3(0, MY - 4, float(cayir_h(0, MY - 4)))
RUNV = 3.1


def kosu(t):
    """çayırda el ele koşu: kahraman ve sevgilinin kök konumları"""
    u = max(t - Z.KOS, 0)
    v = RUNV * min(u / .6, 1) * (1 - .45 * float(ss(Z.KARAR, Z.KAPAN, t)))
    y = CP0[1] + .3 + RUNV * .3 * min(u, .6) ** 2 / .6 + (v * (u - .6) if u > .6 else 0)
    return y


def pose_kadin(t):
    if t < Z.KOS:
        g = 1 - .7 * float(ss(Z.TUTAR + .1, Z.KOS, t))           # eğik → doğrulur (onu çeker)
        P = A.Pose(spine=(-.50 * g, 0, -.08), chest=(-.35 * g, 0, -.10), head=(-.45 * g - .1, 0, .12), capeU=(.25 * g, 0, 0), capeL=(.15 * g, 0, 0))
        A.legs(P, (.12, 0, 0, .14), (-.10, 0, 0, .14), .93 - .06 * g)
        A.arm(P, 'R', 1.25 + .2 * g, -.05, el=.12, wr=.1)
        A.arm(P, 'L', .35, .12, z=-.2, el=.9)
        return P
    ph = ((t - Z.KOS) * RUNV / 2.0) % 1
    P = A.c_run(ph, 'archer')
    P['spine'] = (P['spine'][0] * .6, 0, P['spine'][2])
    look = float(win(12.45, 12.85, 13.35, 13.6, t))          # arkasına dönüp ona gülümser
    P['head'] = (P['head'][0] * .5 + .05, 0, P['head'][2] * .4 - 1.30 * look)
    P['chest'] = (P['chest'][0], 0, P['chest'][2] - .50 * look)
    sw_ = math.sin(ph * TAU)
    A.arm(P, 'R', -.50, .06, el=.18, wr=.1)                    # arkaya uzanıp onun elini tutar
    A.arm(P, 'L', .35 * sw_ + .1, .10, z=-.1, el=.75 + .25 * sw_)
    P['capeU'], P['capeL'] = (-.75 + .15 * math.sin(ph * TAU * 2), 0, .12 * math.sin(ph * TAU)), (-.45 + .25 * math.sin(ph * TAU * 2 - 1), 0, .1 * math.sin(t * 2.3))
    return P


def pose_kh2(t):
    if t < Z.KOS:
        P = A.Pose(spine=(-.25, 0, 0), chest=(-.1, 0, 0), head=(.0, 0, 0))
        A.legs(P, (.10, 0, 0, .15), (-.20, 0, 0, .16), .80 + .14 * float(ss(Z.TUTAR, Z.KOS, t)))
        A.arm(P, 'L', 1.3, .2, el=.2)
        A.arm(P, 'R', .3, .2, el=.6)
        return P
    sl = float(ss(Z.KARAR, Z.KAPAN, t))
    ph = ((t - Z.KOS) * RUNV * (1 - .4 * sl) / 2.1) % 1
    P = A.c_run(ph, 'knight')
    P['spine'] = (P['spine'][0] - .1 * sl, 0, P['spine'][2])
    P['head'] = (P['head'][0] + .25 * sl, 0, P['head'][2])
    A.arm(P, 'L', .65, .04, el=.20)                         # öne, onun eline
    sw_ = math.sin(ph * TAU)
    A.arm(P, 'R', -.4 * sw_, .12, el=.6 + .3 * sw_)
    return P


# ================================================================ göz açısı elleri (kameraya bağlı)
def eldiven(curl):
    """Zırh eldiveni: bilek kenarı orijin, parmaklar +y, avuç -z. curl 0..1"""
    m = A.Mesh()
    w = A.W1('root')
    cs = lambda y, rx, rz: None
    m.loft(np.array([(0, y, 0) for y in (-.20, -.12, -.04, .0)]), np.array([(r, 0, 0) for r in (.058, .052, .046, .048)]), np.array([(0, 0, r) for r in (.050, .045, .038, .034)]), 'steel', w, seg=16)
    m.loft(np.array([(0, y, 0) for y in (-.012, .03, .07, .095)]), np.array([(r, 0, 0) for r in (.050, .056, .058, .055)]), np.array([(0, 0, r) for r in (.030, .028, .024, .022)]), 'steel', w, seg=16, power=2.6)
    for i in range(4):
        x0 = (-.036 + .024 * i)
        L = [.040, .030, .025][::1]
        ln = (1.0, 1.08, 1.02, .85)[i]
        p = v3(x0, .095, .0)
        d = v3(.10 * (x0) * .5, 1, 0)
        ang = 0.
        for j in range(3):
            ang += (.35 + .55 * curl) * (1 if j else .7) + .08 * math.sin(i * 2.3 + j)
            dd = v3(d[0], math.cos(ang), -math.sin(ang))
            dd /= np.linalg.norm(dd)
            q = p + dd * L[j] * ln
            m.tube(p, q, .0105 - .0012 * j, .0098 - .0012 * j, 'steel', w, seg=8)
            m.ball(p, (.0108, .0108, .0108), 'steel', w, seg=8, n=5)
            p = q
    p = v3(-.050, .02, -.012)
    for j, (L, ang) in enumerate(((.035, .5), (.030, .7 + .5 * curl))):
        dd = v3(-.6, math.cos(ang), -.6 * math.sin(ang))
        dd /= np.linalg.norm(dd)
        q = p + dd * L
        m.tube(p, q, .012, .010, 'steel', w, seg=8)
        p = q
    m.rings([0.], [.062], [.054], 'leather', w, cx=0, cy=0, seg=14) if 0 else None
    return m.done()


def mat_kanli(kan):
    n = ML.N('kanli_celik' if kan else 'temiz_celik')
    p = n.attr('rest')
    big = n.noise(p, 9, 6, .6)
    c = n.mix(n.rng(big, .35, .7), (.55, .56, .58), (.33, .33, .35))
    ro = n.rng(big, .3, .75, .16, .34)
    if kan:
        k = n.rng(n.math('ADD', n.noise(p, 14, 7, .7), n.math('MULTIPLY', n.sep(p)[1], -2.2)), .40, .52)
        c = n.mix(k, c, (.13, .005, .004))
        ro = n.mixf(k, ro, .12)
        dirt = n.rng(n.noise(p, 30, 6, .7), .55, .7)
        c = n.mix(n.math('MULTIPLY', dirt, .8), c, (.04, .028, .02))
    n.surf(c, ro, .95, n.bump(n.noise(p, 40, 3), .2, .002), snow=0.)
    return n.m


EL_K, EL_T = mat_kanli(True), mat_kanli(False)


def el_mesh(name, curl, mat):
    d = eldiven(curl)
    ms = list(m_as)
    ms[A.MI['steel']] = mat
    return ML.to_mesh(name, d['V'], d['F'], d['M'], ms, d['V'], d['UV']), d


elk_me, ELD = el_mesh('el_kanli', .25, EL_K)
elt_me, _ = el_mesh('el_temiz', .25, EL_T)
pov_el = obj(elk_me, 'pov')
pov_el.rotation_mode = 'QUATERNION'


def onun_eli(c):
    """Sevgilinin eli: üstten gelir, parmaklar eldivenin sırtını sarar. c: kavrama 0..1"""
    m = A.Mesh()
    w = A.W1('root')
    m.tube(v3(0, -.30, .02), v3(0, -.06, .0), .030, .026, 'linen', w, seg=14)
    m.loft(np.array([(0, y, 0) for y in (-.07, -.03, .02, .06)]), np.array([(r, 0, 0) for r in (.024, .032, .040, .038)]), np.array([(0, 0, r) for r in (.020, .016, .013, .012)]), 'skin', w, seg=14)
    for i in range(4):
        x0 = -.026 + .0175 * i
        p = v3(x0, .055, 0.)
        ang = 0.
        for j, L in enumerate((.034, .024, .019)):
            ang += (.15 + .75 * c) * (1.0 if j else .8)
            dd = v3(0, math.cos(ang), -math.sin(ang))
            q = p + dd * L * (1.0, 1.08, 1.02, .85)[i]
            m.tube(p, q, .0098 - .0010 * j, .0090 - .0010 * j, 'skin', w, seg=9)
            m.ball(q, (.0089 - .001 * j,) * 3, 'skin', w, seg=8, n=5)
            p = q
    m.tube(v3(.034, .0, -.004), v3(.050, .040, -.012 - .03 * c), .010, .008, 'skin', w, seg=7)
    return m.done()


OE = onun_eli(0.)
oe_ms = list(km_)
oe_me = ML.to_mesh('onun_eli', OE['V'], OE['F'], OE['M'], oe_ms, OE['V'], OE['UV'])
oe_o = obj(oe_me, 'pov')
oe_o.rotation_mode = 'QUATERNION'
print('karakterler', round(time.time() - t_start), 'sn', flush=True)

# ================================================================ oklar, alevli ok yağmuru, patlamalar, parçacıklar
r3 = np.random.default_rng(11)
AR = []                 # x0 y0 z0 x1 y1 z1 t0 süre alevli yay
for b in range(46):
    tr = S(Z.UYAN) - .6 + b * S(BEAT) * .5 * 1.0
    n = 26
    sg = np.where(r3.random(n) < .5, -1., 1.)
    y0 = HP0[1] + r3.uniform(-10, 40, n)
    p0 = np.c_[YOL(30) + sg * r3.uniform(40, 70, n), y0, r3.uniform(10, 22, n)]
    y1 = HP0[1] + r3.uniform(-8, 38, n)
    p1 = np.c_[np.array([YOL(y) for y in y1]) + r3.uniform(-14, 14, n), y1, 0 * y1]
    AR.append(np.c_[p0, p1, tr + r3.uniform(0, .5, n), r3.uniform(1.6, 2.4, n), r3.random(n) < .6, r3.uniform(.12, .22, n)])
AR = np.concatenate(AR)
AR[:, 5] = H(AR[:, 3], AR[:, 4])


def arrows(st):
    u = (st - AR[:, 6]) / AR[:, 7]
    m = (u >= 0) & (st < AR[:, 6] + AR[:, 7] + 20)
    a, u = AR[m], np.minimum(u[m], 1)
    d = a[:, 3:6] - a[:, :3]
    hgt = a[:, 9] * np.linalg.norm(d[:, :2], axis=1)
    p = a[:, :3] + d * u[:, None] + np.array((0, 0, 1.)) * (4 * hgt * u * (1 - u))[:, None]
    v = d + np.array((0, 0, 1.)) * (4 * hgt * (1 - 2 * u))[:, None]
    v /= np.linalg.norm(v, axis=1)[:, None]
    return p, v, a[:, 8] > .5, u


PT = []
WIND = np.array((.6, .8, 0.))


def emit(p, v, t0, life, s0, s1, al, heat, kind, drag=2.2, buoy=0., wind=.5):
    n = len(p)
    f = lambda x: np.broadcast_to(np.asarray(x, float), n)
    PT.append(np.c_[p, v, f(t0), f(life), f(s0), f(s1), f(al), f(heat), f(kind), f(drag), f(buoy), f(wind), r3.random(n)])


def dirs(n, up=.5):
    v = r3.normal(size=(n, 3))
    v[:, 2] = np.abs(v[:, 2]) * up + .15
    return v / np.linalg.norm(v, axis=1)[:, None]


def explosion(p, t, s=1.0):
    q = lambda n: np.repeat(np.asarray(p, float)[None], n, 0) + r3.normal(0, .35 * s, (n, 3))
    n = int(26 * s)
    emit(q(n), dirs(n, .9) * r3.uniform(3, 13, (n, 1)) * s, t, r3.uniform(.35, .8, n), .8 * s, 2.7 * s, 1., 1.5, 0, 3.0, 1.5)
    n = int(80 * s)
    emit(q(n), dirs(n, 1.1) * r3.uniform(8, 27, (n, 1)) * s ** .5, t, r3.uniform(.6, 1.9, n), .015, .008, 1., r3.random(n), 2, .9, 0., .3)
    n = int(26 * s)
    emit(q(n), dirs(n, 1.4) * r3.uniform(3, 12, (n, 1)) * s, t, r3.uniform(1.2, 2.8, n), 1.0 * s, 3.6 * s, .45, 0, 3, 2.0, -.3)
    n = int(20 * s)
    emit(q(n), dirs(n, 1.0) * r3.uniform(1, 6, (n, 1)) * s, t + r3.uniform(.05, .3, n), r3.uniform(2.5, 5.0, n), 1.2 * s, 4.6 * s, .44, .10, 0, 1.6, 1.6)


IMPACT = []
for k, (ft, dx, dy, s_) in enumerate(((Z.UYAN + .02, -9, 16, 2.2), (Z.UYAN + 2 * BEAT, 12, 24, 1.6), (Z.KUKRE, -14, 12, 1.8), (Z.SAVAS + BAR, 16, 30, 1.6), (Z.SAVAS + 2 * BAR, -18, 36, 1.8),
                                      (Z.SAVAS + 3 * BAR, 10, 22, 1.5), (Z.SAVAS + 4 * BAR, -11, 40, 1.9), (Z.SAVAS + 5 * BAR, 20, 33, 1.6), (Z.SAVAS + 6 * BAR, -16, 27, 1.7), (Z.SAVAS + 6.5 * BAR, 9, 44, 1.5))):
    y = HP0[1] + dy
    p = v3(YOL(y) + dx, y, 0)
    p[2] = gz(p) + .3
    IMPACT.append((S(ft), p, s_))
    explosion(p, S(ft), s_)
    fires.append([p, 1.2 * s_, S(ft) + .1, 1e9])
# ok saplanınca çamur sıçrar; düşüşte büyük sıçrama
def camur(p, t, n, sp, up=1.2):
    emit(np.repeat(np.asarray(p)[None], n, 0) + r3.normal(0, .12, (n, 3)), dirs(n, up) * r3.uniform(.5, sp, (n, 1)), t + r3.uniform(0, .05, n), r3.uniform(.4, .9, n), .03, .05, 1., 0, 4, .6, -9.)
    emit(np.repeat(np.asarray(p)[None], n // 3, 0), dirs(n // 3, .6) * r3.uniform(.3, 1.5, (n // 3, 1)), t, r3.uniform(.8, 1.6, n // 3), .15, .5, .35, 0, 1, 2.5, .05)


DUS_S = S(Z.DUSUS)
camur(HP0 + v3(0, -1.2, .05), DUS_S, 160, 4.2, 1.6)
camur(HP0 + v3(.4, -.3, .05), S(Z.KAVRAR + .25), 40, 2.0)
# yanan yerlerin dumanı ve kıvılcımı
for p, s, t0, t1 in fires:
    a, b = max(t0, S(Z.UYAN) - 2), S(40) + 1
    n = int((b - a) / .3)
    if n > 0:
        emit(np.repeat(np.asarray(p)[None], n, 0) + r3.normal(0, .25 * s, (n, 3)) + (0, 0, 1.2 * s), r3.normal(0, .3, (n, 3)) + (0, 0, 1.5), np.linspace(a, b, n), r3.uniform(3, 6, n), .5 * s, 2.8 * s, .32, .05, 0, .5, .8, 1.)
        n *= 2
        emit(np.repeat(np.asarray(p)[None], n, 0) + r3.normal(0, .3 * s, (n, 3)) + (0, 0, .6 * s), r3.normal(0, .8, (n, 3)) + (0, 0, 3.0), r3.uniform(a, b, n), r3.uniform(.7, 2.2, n), .011, .006, .9, r3.random(n), 2, .5, 1.2, 1.2)
# darbelerde kıvılcım
for sk, a, _ in ENC:
    hp = hero_root(sk) + v3(math.sin(a), math.cos(a), 0) * .8 + v3(0, 0, 1.3)
    emit(np.repeat(hp[None], 26, 0), r3.normal(size=(26, 3)) * 4 + (0, 0, 1.5), sk, r3.uniform(.15, .45, 26), .008, .004, 1., r3.random(26), 2, 1., -9., 0.)
# vadide yerde süzülen sis ve rüyada uçuşan polen
PT = np.concatenate(PT)
PT = PT[np.argsort(PT[:, 6])]
POL = np.random.default_rng(5).random((2500, 5))
print('parçacık', len(PT), round(time.time() - t_start), 'sn', flush=True)


def particles(t):
    i = np.searchsorted(PT[:, 6], t)
    q = PT[:i]
    a = t - q[:, 6]
    m = a < q[:, 7]
    q, a = q[m], a[m]
    d = q[:, 13]
    e = (1 - np.exp(-d * a)) / d
    grav = np.isin(q[:, 12], (2, 4))
    p = q[:, :3] + q[:, 3:6] * e[:, None] + np.array((0, 0, 1.)) * (q[:, 14] * np.where(grav, .5 * a * a, a))[:, None] + WIND * (q[:, 15] * a)[:, None]
    v = q[:, 3:6] * np.exp(-d * a)[:, None] + np.array((0, 0, 1.)) * (q[:, 14] * np.where(grav, a, 1))[:, None] + WIND * q[:, 15:16]
    return q, p, v, a / q[:, 7], a


co = coll('efekt')
Q_smoke = DG.Quads('duman', DG.mat_puff('p_duman', (.016, .015, .016), (.075, .070, .072)), co, True)
Q_dust = DG.Quads('toz', DG.mat_puff('p_toz', (.05, .035, .025), (.12, .09, .065)), co)
Q_fog = DG.Quads('sis', DG.mat_puff('p_sis', (.30, .32, .38), (.55, .58, .66)), co)
Q_flame = DG.Quads('alev', DG.mat_flame(), co)
Q_spark = DG.Quads('kor', DG.mat_spark(), co)
Q_mud = DG.Quads('damla', DG.mat_puff('p_camur', (.020, .014, .010), (.045, .032, .022)), co)
Q_arrow = DG.Quads('ok', DG.mat_arrow(), co, True)
Q_pol = DG.Quads('polen', DG.mat_spark(), co)

# ================================================================ KAMERA: çekim listesi
cam = bpy.data.objects.new('kamera', bpy.data.cameras.new('kamera'))
sc.collection.objects.link(cam)
sc.camera = cam
cam.rotation_mode = 'QUATERNION'
cam.data.sensor_fit = 'VERTICAL'
cam.data.sensor_height = 24
cam.data.clip_start, cam.data.clip_end = .02, 3000


def look_R(R, pitch=0., roll=0.):
    """Baş kemiğinin gözünden: kamera -Z = yüzün baktığı yön (+y), görüntünün üstü = başın tepesi (+z)"""
    c, s = math.cos(pitch), math.sin(pitch)
    f = R @ v3(0, c, s)
    u = R @ v3(0, -s, c)
    x = np.cross(u, -f)
    M = np.stack([x, u, -f], 1)
    q = Matrix(M.tolist()).to_quaternion()
    return q @ Quaternion((0, 0, 1), roll) if roll else q


def look_v(f, u, roll=0.):
    f = f / np.linalg.norm(f)
    u = u - f * (u @ f)
    u /= np.linalg.norm(u)
    q = Matrix(np.stack([np.cross(u, -f), u, -f], 1).tolist()).to_quaternion()
    return q @ Quaternion((0, 0, 1), roll) if roll else q


def pov_q(a, side=0., roll=0.):
    """Sırtüstü yatanın gözü: gökyüzüne bakar, görüntünün üstü başın yönü. a>0 ayaklara doğru eğilir"""
    f = UP * math.cos(a) - U_HEAD * math.sin(a) + SIDE_H * side
    u = U_HEAD * math.cos(a) + UP * math.sin(a)
    return look_v(f, u, roll)


def look(p, at, roll=0.):
    d = Vector(at) - Vector(p)
    q = d.to_track_quat('-Z', 'Y')
    return q @ Quaternion((0, 0, 1), roll) if roll else q


def bone(P, b, root, yaw, local=(0, 0, 0)):
    """Kemiğin dünya konumu ve dönüşü"""
    _, R, T = A.solve(P)
    i = A.BI[b]
    c, s = math.cos(yaw), math.sin(yaw)
    Rz = np.array([[c, -s, 0], [s, c, 0], [0, 0, 1]])
    return Rz @ (T[i] + R[i] @ np.asarray(local, float)) + root + v3(0, 0, gz(root) if root[1] < MY - 500 else 0), Rz @ R[i]


_h = bone(DEAD, 'head', HP0, YAW0)[0] - bone(DEAD, 'chest', HP0, YAW0)[0]
UP = v3(0, 0, 1)
U_HEAD = v3(_h[0], _h[1], 0) / np.linalg.norm(_h[:2])
SIDE_H = np.cross(UP, U_HEAD)
KAFA_YER = bone(DEAD, 'head', HP0, YAW0, (0, .09, .07))[0]


def hero_world(t):
    p, yaw, P, kil, okd = pose_hero(t)
    return p + v3(0, 0, gz(p)), yaw, P


def orbit(c, r, h, a, at_h=1.2):
    p = c + v3(math.cos(a) * r, math.sin(a) * r, h)
    p[2] = max(p[2], gz(p) + .35)
    return p, c + v3(0, 0, at_h)


SHK = np.random.default_rng(2).normal(size=(4000, 3))


def shake(t, amp):
    i = int(t * 60) % 3990
    w = t * 60 - int(t * 60)
    return (SHK[i] * (1 - w) + SHK[i + 1] * w) * amp


def camera(t):
    """→ konum, dönüş, odak uzaklığı (mm), netlik uzaklığı, diyafram"""
    st = S(t)
    hp, yaw, P = hero_world(t)
    fwd = v3(-math.sin(yaw), math.cos(yaw), 0)
    side = v3(math.cos(yaw), math.sin(yaw), 0)
    if t < 2.084:                                       # açılış: sisli vadide meşaleli kol
        u = t / 2.084
        p = hp + v3(9 - 3 * u, -11 + 5 * u, 5.5 - 2.2 * u)
        at = hp + v3(0, 9, 1.0)
        return p, look(p, at), 30, np.linalg.norm(at - p), 2.8
    if t < 3.65:                                        # önünden: tetikte yürüyüş
        u = (t - 2.084) / 1.57
        p = hp + fwd * (3.4 - .4 * u) + side * (.9 - .3 * u) + v3(0, 0, 1.55)
        at = hp + v3(0, 0, 1.45)
        return p + shake(t, .006), look(p, at), 45, np.linalg.norm(at - p), 2.0
    if t < 4.35:                                        # miğfer yakın: sesi duyar, başını çevirir
        u = (t - 3.65) / .7
        hd, _ = bone(P, 'head', hp - v3(0, 0, gz(hp)), yaw, (0, .05, .08))
        p = hd + fwd * 1.05 + side * (.75 - .25 * u) + v3(0, 0, .05)
        return p, look(p, hd), 58, np.linalg.norm(hd - p), 2.0
    if t < Z.ISABET:                                    # okun peşinde
        ch, _ = bone(P, 'chest', hp - v3(0, 0, gz(hp)), yaw, (.04, .15, .07))
        k = (st - S(4.35)) / (HIT_S - S(4.35))
        pa = lerp(OK_KAYNAK, ch, .55 + .45 * k)
        d = (ch - OK_KAYNAK) / np.linalg.norm(ch - OK_KAYNAK)
        p = pa - d * 1.4 + v3(0, 0, .25) + np.cross(d, v3(0, 0, 1)) * .35
        return p, look(p, ch), 42, np.linalg.norm(ch - p) * .6, 2.4
    if t < Z.POV:                                       # sırtüstü çamura: yandan, ağır çekim
        u = (t - Z.ISABET) / (Z.POV - Z.ISABET)
        p = HP0 + v3(0, 0, gz(HP0)) + side * 3.6 + fwd * (-.4 - .6 * u) + v3(0, 0, .65 - .25 * u)
        at = HP0 + v3(0, 0, gz(HP0)) + fwd * (-.5 - .4 * u) + v3(0, 0, .85 - .45 * u)
        return p + shake(t, .01 * float(ss(Z.DUSUS - .1, Z.DUSUS, t))), look(p, at), 35, np.linalg.norm(at - p), 2.2
    if t < Z.GECIS:                                     # göz açısı: yukarı bakar
        p = KAFA_YER + shake(t, .004)
        k = float(ss(Z.EL - .2, Z.GECIS - .3, t))
        return p, pov_q(.12 + .22 * k, .10 * (1 - k), .06 * math.sin(t * .8)), 19, 1.6 + 1.8 * (1 - k), 1.6
    if t < Z.KOS:                                       # çayır: aynı göz açısı, sonra doğrulur
        u = float(ss(Z.TUTAR + .05, Z.KOS - .02, t))
        p0 = CPG + v3(0, 0, KAFA_YER[2] - gz(HP0))
        p = p0 + v3(0, 0, 1.42 * u) - U_HEAD * .25 * u
        q0 = pov_q(.34, 0., .06 * math.sin(t * .8))
        q1 = look(p, CPG - U_HEAD * 1.1 + v3(0, 0, 1.45))
        return p, q0.slerp(q1, u), 19 + 9 * u, 1.6 - .4 * u, 1.6
    if t < 12.5:                                        # el ele koşu: yandan, alçak, güneş arkada
        y = kosu(t)
        p = v3(-4.2, y - .8, 1.0 + float(cayir_h(-4, y)))
        at = v3(0, y + .7, 1.0 + float(cayir_h(0, y)))
        return p + shake(t, .006), look(p, at, -.03), 32, np.linalg.norm(at - p), 2.0
    if t < Z.KAPAN:                                     # önden: yavaşlar, o arkasına bakar
        y = kosu(t)
        hz = float(cayir_h(0, y))
        u = (t - 12.5) / (Z.KAPAN - 12.5)
        p = v3(.80 - .1 * u, y - 1.15 + .2 * u, 1.92 + hz)
        kz = np.array(kd_o.location)
        at = kz + v3(0, 0, 1.55 * .94)
        return p + shake(t, .006), look(p, at), 58, np.linalg.norm(at - p), 2.0
    if t < Z.UYAN:                                      # göz açısı: o önde, bulanık
        y = kosu(t)
        p = v3(.15, y + .0, 1.62 + float(cayir_h(0, y)))
        at = v3(-.4, y + 4, 1.45 + float(cayir_h(0, y)))
        return p + shake(t, .02), look(p, at), 26, .6, 1.2
    if t < Z.BAKAR:                                     # uyanış: gece, alevli oklar
        u = float(ss(Z.UYAN, Z.UYAN + .2, t))
        p = KAFA_YER + shake(t, .03 * (1 - float(ss(Z.UYAN, Z.BAKAR, t))) + .006)
        return p, pov_q(-.10 + .25 * float(ss(Z.UYAN, Z.BAKAR, t)), 0., .2 * (1 - u)), 17, 12, 2.8
    if t < Z.KAVRAR:                                    # göğsündeki kırık oka bakar
        hd, _ = bone(P, 'head', HP0, YAW0, (0, .06, .07))
        ch, _ = bone(P, 'chest', HP0, YAW0, OKP - v3(*A.REST['chest']))
        u = float(ss(Z.BAKAR, Z.KAVRAR, t))
        p = ch + side * .55 - fwd * (.35 - .10 * u) + v3(0, 0, .75 - .15 * u)
        at = ch * .7 + hd * .3
        return p + shake(t, .004), look(p, at), 35, np.linalg.norm(ch - p), 2.2
    if t < 16.67:                                       # kılıcı kavrayan el
        wr, _ = bone(P, 'wrR', HP0, YAW0, (0, 0, -.06))
        g0 = HP0 + v3(0, 0, gz(HP0))
        p = g0 + side * 2.2 - fwd * .9 + v3(0, 0, .45)
        at = wr * .6 + (g0 + v3(0, 0, .35)) * .4
        return p, look(p, at), 32, np.linalg.norm(wr - p), 2.2
    if t < Z.SAVAS:                                     # doğrulur ve kükrer: alttan, ateş arkada
        u = (t - 16.67) / (Z.SAVAS - 16.67)
        g0 = HP0 + v3(0, 0, gz(HP0))
        p = g0 + fwd * (3.0 - 1.0 * u) + side * (-.6 + .2 * u) + v3(0, 0, .35)
        at = g0 + v3(0, 0, .6 + 1.0 * float(ss(16.7, 17.6, t)))
        return p + shake(t, .02 * float(ss(Z.KUKRE - .1, Z.KUKRE, t)) * (1 - float(ss(Z.KUKRE, Z.KUKRE + .8, t)))), look(p, at), 22, np.linalg.norm(at - p), 2.0
    if t < Z.SAVAS_SON:                                 # FPV: her ölçü yeni bir uçuş
        k = int((t - Z.SAVAS) / BAR)
        u = (t - Z.SAVAS - k * BAR) / BAR
        su = (st - S(Z.SAVAS + k * BAR)) / (S(Z.SAVAS + (k + 1) * BAR) - S(Z.SAVAS + k * BAR))        # olay saatiyle: darbede yavaş, arada hızlı
        c = hp
        if k == 0:
            p, at = orbit(c, 3.6, 1.5, yaw + 2.5 - 3.6 * su, 1.25)
        elif k == 1:
            p = c + side * (-2.2 + 3.5 * su) + fwd * (-4.5 + 2.5 * su) + v3(0, 0, .45)
            at = c + v3(0, 0, 1.0) + fwd * 1.0
        elif k == 2:
            p, at = orbit(c, 5.8 - 1.5 * su, 4.2 - 1.8 * su, yaw - 1.0 + 3.4 * su, 1.1)
        elif k == 3:
            p, at = orbit(c, 2.4, .7, yaw + 4.0 - 4.2 * su, 1.35)
        elif k == 4:
            p, at = orbit(c, 3.0 + 3 * su, 1.0 + 4.5 * su, yaw + 1.2 + 3.0 * su, 1.0)
        elif k == 5:
            p = c + fwd * (7.5 - 5.0 * su) + side * (1.2 * math.sin(su * 3)) + v3(0, 0, 1.1)
            at = c + v3(0, 0, 1.25)
        else:
            p, at = orbit(c, 4.5 + 5 * su, 2.0 + 2.5 * su, yaw + 3.6 - 1.2 * su, 1.1)
        p = p + shake(t, .012)
        return p, look(p, at, .14 * math.sin(su * math.pi) * (1 if k % 2 else -1)), 18 if k != 3 else 16, np.linalg.norm(at - p), 2.8
    if t < Z.DUSER_KILIC:                               # şafak: son düşman düştü, omuzlar düşer
        u = (t - Z.SAVAS_SON) / (Z.DUSER_KILIC - Z.SAVAS_SON)
        p = hp + fwd * (3.4 - .6 * u) + side * 1.5 + v3(0, 0, 1.3)
        at = hp + v3(0, 0, 1.25)
        return p, look(p, at), 40, np.linalg.norm(at - p), 2.0
    if t < Z.YIGILIR:                                   # kılıç kayar, toprağa saplanır, diz çöker
        u = (t - Z.DUSER_KILIC) / (Z.YIGILIR - Z.DUSER_KILIC)
        p = hp + side * 1.9 + fwd * .9 + v3(0, 0, .55 + .1 * u)
        at = hp + fwd * .35 + side * .25 + v3(0, 0, .55 - .15 * u)
        return p, look(p, at), 32, np.linalg.norm(at - p), 2.0
    u = (t - Z.YIGILIR) / (Z.END - Z.YIGILIR)           # tanrının gözü: yükselen vinç
    e = u * u * (3 - 2 * u)
    h = 3.0 + 70 * e ** 1.4
    a = yaw + .6 * e
    p = hp + v3(math.cos(a) * .4, math.sin(a) * .4, h)
    at = hp + v3(0, 0, 0)
    return p, look(p, at, .6 * e), 24 + 6 * e, h, 4.0


# ================================================================ ışıklar
NST = 44
lamps = []
for i in range(NST):
    l = bpy.data.lights.new(f'ates{i}', 'POINT')
    l.color = (1., .46, .16)
    l.shadow_soft_size = .3
    o = bpy.data.objects.new(l.name, l)
    sc.collection.objects.link(o)
    lamps.append((l, o))
FP = np.array([f[0] for f in fires])
FS = np.array([f[1] for f in fires])
FT = np.array([(f[2], f[3]) for f in fires])
FR = rng.random(len(fires))

# ================================================================ kompozisyon: mesafe sisi + parlama
vl = bpy.context.view_layer
vl.use_pass_mist = True
ms = sc.world.mist_settings
ms.start, ms.depth, ms.falloff = 0., 1000., 'LINEAR'
tree = bpy.data.node_groups.new('Komp', 'CompositorNodeTree')
sc.compositing_node_group = tree
sc.render.use_compositing = True
cn = ML.N('', tree)
tree.interface.new_socket(name='Image', in_out='OUTPUT', socket_type='NodeSocketColor')
rl, go = tree.nodes.new('CompositorNodeRLayers'), tree.nodes.new('NodeGroupOutput')
kv = tree.nodes.new('ShaderNodeValue')
sv = tree.nodes.new('ShaderNodeValue')
dnm = tree.nodes.new('CompositorNodeDenoise')
tree.links.new(rl.outputs['Mist'], dnm.inputs[0])
MIST = cn.sep(dnm.outputs[0])[0]
fog = cn.math('SUBTRACT', 1., cn.math('POWER', 2.71828, cn.math('MULTIPLY', MIST, cn.math('MULTIPLY', kv.outputs[0], -1000.))))
skyf = cn.rng(MIST, .70, 1.)
fac = cn.math('MULTIPLY', fog, cn.math('SUBTRACT', 1., cn.math('MULTIPLY', skyf, cn.math('SUBTRACT', 1., sv.outputs[0]))))
mx = tree.nodes.new('ShaderNodeMix')
mx.data_type = 'RGBA'
tree.links.new(fac, mx.inputs[0])
tree.links.new(rl.outputs['Image'], mx.inputs[6])
FOGC = mx.inputs[7]
gl = tree.nodes.new('CompositorNodeGlare')
for k_, v_ in (('Type', 'Bloom'), ('Quality', 'High'), ('Threshold', 1.3), ('Strength', .42), ('Size', .66), ('Saturation', 1.0)):
    try:
        gl.inputs[k_].default_value = v_
    except Exception as e:
        print('glare', k_, e)
tree.links.new(mx.outputs[2], gl.inputs['Image'])
tree.links.new(gl.outputs['Image'], go.inputs[0])

# ================================================================ render ayarı: GPU tam yük
r = sc.render
r.engine = 'CYCLES'
pr = bpy.context.preferences.addons['cycles'].preferences
pr.compute_device_type = 'OPTIX'
pr.get_devices()
for d in pr.devices:
    d.use = d.type == 'OPTIX'
c = sc.cycles
c.device = 'GPU'
c.samples, c.adaptive_threshold, c.adaptive_min_samples = int(OPT.get('samples', 40)), .03, 8
c.use_animated_seed = True
c.max_bounces, c.diffuse_bounces, c.glossy_bounces, c.transmission_bounces, c.transparent_max_bounces = 4, 2, 2, 2, 160
c.use_denoising, c.denoiser = True, 'OPENIMAGEDENOISE'
for k_, v_ in (('denoising_use_gpu', True), ('denoising_prefilter', 'FAST'), ('use_auto_tile', False), ('debug_use_spatial_splits', False), ('debug_use_compact_bvh', False)):
    try:
        setattr(c, k_, v_)
    except Exception as e:
        print('ayar', k_, e)
c.sample_clamp_direct, c.sample_clamp_indirect = 30., 4.
c.use_light_tree = True
c.caustics_reflective = c.caustics_refractive = False
r.resolution_x, r.resolution_y, r.resolution_percentage = Z.W, Z.H, int(OPT.get('scale', 100))
r.fps = Z.FPS
r.use_motion_blur, r.motion_blur_shutter = 'noblur' not in OPT, .5
r.use_persistent_data = False          # True iken bazı askerlerin rengi bozuluyor (siyah/mor)
r.image_settings.file_format, r.image_settings.compression = 'PNG', 25
sc.view_settings.view_transform, sc.view_settings.look = 'AgX', 'AgX - Medium High Contrast'
cam.data.dof.use_dof = True

# ================================================================ kare kurulumu
HM = {}             # kameraya yakın askerler için kareye özel ağlar
hm_used = []
ustat = [None] * NU
HANDC = {}
kafasiz_F = ~(KB['W'][:, A.BI['head']] > .3)[KB['F']].any(1)
kh_me3 = ML.to_mesh('kahraman_kafasiz', KB['V'], KB['F'][kafasiz_F], KB['M'][kafasiz_F], m_as, KB['V'], KB['UV'])
CUR = {}


def axes(y_dir, up=v3(0, 0, 1)):
    y = y_dir / np.linalg.norm(y_dir)
    x = np.cross(y, up)
    if np.linalg.norm(x) < 1e-4:
        x = np.cross(y, v3(1, 0, 0))
    x /= np.linalg.norm(x)
    return np.stack([x, y, np.cross(x, y)], 1)


def M4(R, p):
    M = np.eye(4)
    M[:3, :3], M[:3, 3] = R, p
    return Matrix(M.tolist())


KILIC_YER = bone(pose_hero(Z.KAVRAR + .3)[2], 'wrR', HP0, YAW0, (0, .004, -.07))[0]


def place_hero(t):
    p, yaw, P, kil, okd = pose_hero(t)
    st = S(t)
    g = p + v3(0, 0, gz(p))
    pov = (Z.POV <= t < Z.GECIS) or (Z.UYAN <= t < Z.KAVRAR)
    V = A.skin(KB, P)
    me = kh_me3 if pov else (kh_me if kil else kh_me2)
    me.vertices.foreach_set('co', V.astype(np.float32).ravel())
    me.update()
    kh.data = me
    kh.location, kh.rotation_euler = g, (0, 0, yaw)
    kh.hide_render = Z.GECIS <= t < Z.UYAN
    # ok
    ok_o.hide_render = kh.hide_render or (okd == 'ucus' and st < S(3.95))
    if okd == 'ucus':
        tip = bone(P, 'chest', p, yaw, OKP - v3(*A.REST['chest']))[0]
        k = (st - S(3.95)) / (HIT_S - S(3.95))
        d = tip - OK_KAYNAK
        pos = OK_KAYNAK + d * min(max(k, 0), 1)
        ok_o.data = ok_tam
        ok_o.matrix_world = M4(axes(d), pos)
    else:
        pos, R = bone(P, 'chest', p, yaw, OKP - v3(*A.REST['chest']))
        ok_o.data = ok_tam if okd == 'tam' else ok_kir
        yw = R @ OKY
        ok_o.matrix_world = M4(axes(-yw), pos - yw * .07)
    # kılıç
    kilic.hide_render = kil or kh.hide_render
    if not kil:
        side = v3(math.cos(yaw), math.sin(yaw), 0)
        fwd = v3(-math.sin(yaw), math.cos(yaw), 0)
        if t < Z.SAVAS_SON:
            q = KILIC_YER.copy()
            q[2] = gz(q) + .03
            kilic.matrix_world = M4(axes(fwd * .9 + side * .4, v3(0, 0, 1)), q - (fwd * .9 + side * .4) / np.linalg.norm(fwd * .9 + side * .4) * .02)
        else:
            Rw, Tw = A.hand(pose_hero(Z.DUSER_KILIC - .01)[2])
            c_, s_ = math.cos(yaw), math.sin(yaw)
            Rz = np.array([[c_, -s_, 0], [s_, c_, 0], [0, 0, 1]])
            h0 = Rz @ Tw + g
            R0 = Rz @ Rw
            u = min(max((st - S(Z.DUSER_KILIC)) / .34, 0), 1)
            yd0 = R0[:, 1]
            yd1 = (-.25 * side + .2 * fwd + v3(0, 0, -1.))
            yd = yd0 * (1 - u) + yd1 / np.linalg.norm(yd1) * u
            tip_target = g + side * .55 + fwd * .45
            tip_target[2] = gz(tip_target) - .22
            pos = h0 * (1 - u * u) + (tip_target - yd1 / np.linalg.norm(yd1) * .9) * u * u
            kilic.matrix_world = M4(axes(yd, side), pos)
    return g, yaw, P


def place_dream(t):
    y = kosu(t)
    gk = lambda x, yy: float(cayir_h(x, yy))
    if t < Z.KOS:
        kp = CPG - U_HEAD * 1.05 + SIDE_H * .12
        dd = U_HEAD
        a_ = math.atan2(-dd[0], dd[1])
        kp[2] = gk(kp[0], kp[1])
        if 'tutma' in CUR:      # sağ eli, uzanan eldivene otursun
            _, Rk, Tk = A.solve(pose_kadin(t))
            c_, s_ = math.cos(a_), math.sin(a_)
            Rz = np.array([[c_, -s_, 0], [s_, c_, 0], [0, 0, 1]])
            wv = kp + Rz @ ((Tk[A.BI['wrR']] + Rk[A.BI['wrR']] @ v3(0, .004, -.07)) * .94)
            kp = kp + (CUR['tutma'] - wv) * float(ss(Z.GECIS + .1, Z.TUTAR, t))
        kd_o.location, kd_o.rotation_euler = tuple(kp), (0, 0, a_)
        hp = v3(0, CP0[1] - .1, 0)
    else:
        kp = v3(-.75, y + 1.05, 0)
        kd_o.location, kd_o.rotation_euler = (kp[0], kp[1], gk(kp[0], kp[1])), (0, 0, 0)
        hp = v3(0, y, 0)
    V = A.skin(KD, pose_kadin(t))
    kd_me.vertices.foreach_set('co', V.astype(np.float32).ravel())
    kd_me.update()
    Pk = pose_kh2(t)
    V = A.skin(KB, Pk)
    kh2.data.vertices.foreach_set('co', V.astype(np.float32).ravel())
    kh2.data.update()
    kh2.location, kh2.rotation_euler = (hp[0], hp[1], gk(hp[0], hp[1])), (0, 0, 0)
    if t >= Z.KOS:              # onun sağ eli, kahramanın sol eline otursun
        _, Rh, Th = A.solve(Pk)
        _, Rk, Tk = A.solve(pose_kadin(t))
        a_ = Th[A.BI['wrL']] + Rh[A.BI['wrL']] @ v3(0, .004, -.07)
        b_ = (Tk[A.BI['wrR']] + Rk[A.BI['wrR']] @ v3(0, .004, -.07)) * .94
        loc = np.array(kh2.location) + a_ - b_
        kd_o.location = (loc[0], loc[1], loc[2])
    kh2.hide_render = t < Z.KOS + .2 or t >= Z.KAPAN
    ph = (t * .55) % 1
    pc = np.array(CUR['shot'][0]) if 'shot' in CUR else np.array(kd_o.location) + v3(0, -3, 1.5)
    yuz = np.array(kd_o.location) + v3(0, 0, 1.5)
    d = yuz - pc
    dolgu.location = pc + v3(0, 0, .15) - d / np.linalg.norm(d) * .3
    dolgu.rotation_quaternion = Vector(d).to_track_quat('-Z', 'Y')
    dolgu_l.energy = 22. * min(1., np.linalg.norm(d) ** 2 / 4)
    for o, s_, rn in cimler:
        o.data = CIM[s_][int((ph + rn * .3) * NCF) % NCF]


def place_pov(t, pc, q):
    """Kameraya bağlı eller"""
    R = np.array(q.to_matrix())
    el_on = Z.EL - .3 <= t < Z.KOS
    pov_el.hide_render = not el_on
    oe_o.hide_render = True
    if not el_on:
        return
    if t < Z.GECIS:
        u = float(ss(Z.EL - .3, Z.GECIS - .25, t))
        tr = .010 * math.sin(t * 37) + .006 * math.sin(t * 23 + 1)
        lp = v3(.06 + .03 * (1 - u) + tr, -.42 + .36 * u + tr * .6, -.40 - .02 * u)
        pov_el.data = elk_me
    else:
        u = float(ss(Z.TUTAR + .05, Z.KOS + .1, t))
        lp = v3(.07, -.18 - .25 * u, -.72)
        pov_el.data = elt_me
    yv = v3(-.15, .62, -.75)
    zv = v3(.1, .25, .85)
    yv /= np.linalg.norm(yv)
    xv = np.cross(yv, zv)
    xv /= np.linalg.norm(xv)
    zv = np.cross(xv, yv)
    Rl = np.stack([xv, yv, zv], 1)
    pov_el.matrix_world = M4(R @ Rl, np.array(pc) + R @ lp)
    CUR['tutma'] = np.array(pc) + R @ (lp + Rl @ v3(0, .11, -.01))
    if False:
        k = float(ss(Z.GECIS + .1, Z.TUTAR, t))
        cc = float(ss(Z.TUTAR - .15, Z.TUTAR + .2, t))
        d = onun_eli(cc)
        oe_me.vertices.foreach_set('co', d['V'].astype(np.float32).ravel())
        oe_me.update()
        hp_ = lp + Rl @ v3(0, .055, .0)
        p2 = hp_ + v3(.0, .38 * (1 - k) + .02, .035)
        y2 = v3(.05, -1., -.3)
        y2 /= np.linalg.norm(y2)
        z2 = v3(0, -.3, 1.)
        x2 = np.cross(y2, z2)
        x2 /= np.linalg.norm(x2)
        z2 = np.cross(x2, y2)
        oe_o.matrix_world = M4(R @ np.stack([x2, y2, z2], 1), np.array(pc) + R @ p2)


def setup(fr):
    t = fr / Z.FPS
    st = S(t)
    ruya = Z.GECIS <= t < Z.UYAN
    DG.SUN_AZ = math.radians(90 if ruya else 70)
    k = sky.set(t, air)
    air['Saat'].default_value = st
    kv.outputs[0].default_value, sv.outputs[0].default_value = float(k['k']), float(k['sky'])
    FOGC.default_value = (*(k['fog'] * float(k['world']) * 1.25), 1)
    for n_ in ('vadi', 'asker', 'kahraman', 'efekt'):
        C_[n_].hide_render = ruya
    C_['cayir'].hide_render = not ruya
    if Z.KOS <= t < Z.UYAN:
        place_dream(t)
    pc, q, lens, ds, fs = camera(t)
    CUR['shot'] = (pc, q, lens, ds, fs)
    cam.location, cam.rotation_quaternion, cam.data.lens = Vector(pc), q, lens
    cam.data.dof.focus_distance, cam.data.dof.aperture_fstop = max(ds, .05), fs
    C = np.array(pc)
    R, U, F_ = (np.array(q @ Vector(v)) for v in ((1, 0, 0), (0, 1, 0), (0, 0, -1)))
    place_pov(t, pc, q)
    if ruya:
        place_dream(t)
        if 'debug' in OPT:
            print('DBG', fr, 'cam', np.round(C, 2), 'kiz', np.round(np.array(kd_o.location), 2), 'kh2', np.round(np.array(kh2.location), 2), 'tut', np.round(CUR.get('tutma', 0), 2))
        for l, o in lamps:
            l.energy = 0.
        fx_ruya(t, C, R, U, F_)
        return
    g, yaw, P = place_hero(t)
    place_yoldas(t)
    # ---- askerler
    Pp, Yw, Cl, Ph, Vs = ustate(st)
    dist = np.linalg.norm(Pp + (0, 0, 1) - C, axis=1)
    near = np.flatnonzero(Vs & (dist < 9) & ((Pp - C) @ F_ > -1.5))
    near = near[np.argsort(dist[near])][:24]
    hs = set(near.tolist())
    cnt = {}
    for i in range(NU):
        o = units[i]
        if not Vs[i] or dist[i] < .8:
            o.hide_render = True
            continue
        o.hide_render = False
        kd, c_ = UN[i]['kind'], int(Cl[i])
        o.location, o.rotation_euler.z = Pp[i], Yw[i]
        if i in hs:
            j = cnt[kd] = cnt.get(kd, -1) + 1
            b = BODY[KINDS[kd]]
            V = A.skin(b, A.CLIPS[CLIP[c_]](float(Ph[i]), KINDS[kd]))
            if (kd, j) not in HM:
                HM[kd, j] = ML.to_mesh(f'h{kd}_{j}', V, b['F'], b['M'], m_as, b['V'], b['UV'])
            me = HM[kd, j]
            me.vertices.foreach_set('co', V.astype(np.float32).ravel())
            me.update()
            o.data = me
            ustat[i] = None
        else:
            nb = BIN[CLIP[c_]]
            b_ = int(Ph[i] * nb) % nb if CLIP[c_] in A.LOOPS else min(int(round(Ph[i] * (nb - 1))), nb - 1)
            if ustat[i] != (c_, b_):
                o.data = cmesh(kd, c_, b_)
                ustat[i] = (c_, b_)
    fx(t, st, k, C, R, U, F_, Pp, Yw, Cl, Ph, Vs)


def subframe(t):
    """hareket bulanıklığı: yalnız kamera (aynı çekim içinde) ve kahraman kökü"""
    pass


def fx_ruya(t, C, R, U, F_):
    for Q in (Q_smoke, Q_dust, Q_flame, Q_spark, Q_mud, Q_arrow, Q_fog):
        Q.write(np.zeros((0, 3)), 0, 0, np.zeros(0), np.zeros((0, 3)))
    # güneşte uçuşan polen ve tohumlar
    s = POL
    B = np.array((9., 9., 4.))
    pw = s[:, :3] * 2 * B + np.stack([np.sin(t * .7 + s[:, 3] * 40), np.cos(t * .5 + s[:, 4] * 40), np.sin(t * .9 + s[:, 4] * 30) * .5], -1) * .4 + v3(.3, .25, .05) * t
    ctr = C + F_ * 6
    pw = ctr + (pw - ctr + B) % (2 * B) - B
    d = np.linalg.norm(pw - C, axis=1)
    m = d > .4
    r0 = (.006 + .006 * s[m, 4]) * (1 + d[m] * .02)
    Q_pol.write(pw[m], R * r0[:, None], U * r0[:, None], s[m, 3], np.c_[.10 + .25 * s[m, 3], .5 * np.ones(m.sum()), 0 * r0])


def fx(t, st, k, C, R, U, F_, Pp, Yw, Cl, Ph, Vs):
    gece = float(k['gece'])
    Zup = np.array((0, 0, 1.))
    Q_pol.write(np.zeros((0, 3)), 0, 0, np.zeros(0), np.zeros((0, 3)))
    q, p, v, u, age = particles(st)
    d = np.linalg.norm(p - C, axis=1)
    fr_ok = ((p - C) @ F_ > -1) & (d < 400)
    for kds, Q, lim in (((0,), Q_smoke, 2600), ((1, 3), Q_dust, 1500)):
        m = np.isin(q[:, 12], kds) & fr_ok
        if m.sum() > lim:
            idx = np.flatnonzero(m)
            m = np.zeros_like(m)
            m[idx[np.argsort(d[idx] / (q[idx, 9] + .1))[:lim]]] = True
        qq, uu = q[m], u[m]
        s = qq[:, 8] + (qq[:, 9] - qq[:, 8]) * uu ** .5
        al = qq[:, 10] * np.minimum(1, uu * 9) * (1 - uu) ** 1.3 * np.clip((d[m] - .8 * s - .3) / 2.0, 0, 1)
        an = qq[:, 16] * 6.28 + (qq[:, 16] - .5) * age[m] * .5
        X, Y_ = R * np.cos(an)[:, None] + U * np.sin(an)[:, None], -R * np.sin(an)[:, None] + U * np.cos(an)[:, None]
        Q.write(p[m], X * s[:, None], Y_ * s[:, None], qq[:, 16], np.c_[al, qq[:, 11] * np.clip(1 - uu * 1.25, 0, 1) ** 1.5 if Q is Q_smoke else 0 * al, age[m]])
    # çamur damlaları
    m = (q[:, 12] == 4) & fr_ok & (d > .3)
    qq, uu, vv, pp = q[m], u[m], v[m], p[m]
    sz = .012 + .02 * qq[:, 16]
    vn = vv / (np.linalg.norm(vv, axis=1)[:, None] + 1e-6)
    sd = np.cross(vn, C - pp)
    sd /= np.linalg.norm(sd, axis=1)[:, None] + 1e-6
    Q_mud.write(pp, sd * sz[:, None], vn * (sz * 1.8)[:, None] + vv * .006, qq[:, 16], np.c_[np.ones(len(pp)) * .95, 0 * sz, 0 * sz])
    # kıvılcımlar
    m = (q[:, 12] == 2) & fr_ok & (d < 150) & (d > .5)
    qq, uu, vv, pp = q[m], u[m], v[m], p[m]
    wdt = np.maximum(np.minimum(qq[:, 8] * (1 - .6 * uu), d[m] * .0011), d[m] * .00036)
    side = np.cross(vv, C - pp)
    side /= np.linalg.norm(side, axis=1)[:, None] + 1e-6
    Q_spark.write(pp, side * wdt[:, None], vv * .017 + vv / (np.linalg.norm(vv, axis=1)[:, None] + 1e-6) * wdt[:, None], np.zeros(len(pp)), np.c_[(1 - uu) ** .7, qq[:, 11], 0 * uu])
    # alevler: yangınlar + meşaleler + alevli ok uçları
    on = (FT[:, 0] <= st) & (FT[:, 1] > st)
    df = np.linalg.norm(FP - C, axis=1)
    mm = np.flatnonzero(on & (df < 400) & ((FP - C) @ F_ > -3))
    gr = np.clip((st - FT[mm, 0]) / 1.2, 0, 1) ** .7
    base, sz, rn = [FP[mm]], [FS[mm] * gr], [FR[mm]]
    tp = []
    for i in torchers:
        if not Vs[i]:
            continue
        kd, c_ = UN[i]['kind'], int(Cl[i])
        nb = BIN[CLIP[c_]]
        b_ = int(Ph[i] * nb) % nb if CLIP[c_] in A.LOOPS else min(int(round(Ph[i] * (nb - 1))), nb - 1)
        if (kd, c_, b_) not in HANDC:
            HANDC[kd, c_, b_] = A.hand(A.CLIPS[CLIP[c_]](phase(c_, b_), KINDS[kd]))
        Rh, Th = HANDC[kd, c_, b_]
        l = Th + Rh @ np.array((0, .52, 0))
        a = float(Yw[i])
        tp.append((i, Pp[i] + np.array((math.cos(a) * l[0] - math.sin(a) * l[1], math.sin(a) * l[0] + math.cos(a) * l[1], l[2]))))
    if tp:
        base.append(np.array([x[1] for x in tp]))
        sz.append(np.full(len(tp), .40))
        rn.append(np.array([(x[0] * .618) % 1 for x in tp]))
    base, sz, rn = np.concatenate(base), np.concatenate(sz), np.concatenate(rn)
    Pf, Xf, Yf, Rf, Kf = [], [], [], [], []
    dz = np.linalg.norm(base - C, axis=1)
    vw = np.maximum(sz, dz * .0016)
    for j, (ox, w, h, pw) in enumerate(((0., .62, 1.15, 1.), (.26, .42, .80, .8), (-.28, .40, .72, .8))):
        mk = np.ones(len(base), bool) if j == 0 else (sz > .7) & (dz < 120)
        a = rn[mk] * 6.28 + j
        Pf.append(base[mk] + R * (ox * sz[mk])[:, None] + Zup * (vw[mk] * h * .86)[:, None])
        Xf.append(R * (vw[mk] * w)[:, None])
        Yf.append(Zup * (vw[mk] * h)[:, None] + WIND * (vw[mk] * h * .22)[:, None])
        Rf.append((rn[mk] + j * .31) % 1)
        Kf.append(np.c_[np.ones(mk.sum()), pw * np.full(mk.sum(), .55 + .45 * gece), st + rn[mk] * 20])
    pa, va, fa, ua = arrows(st)
    da = np.linalg.norm(pa - C, axis=1)
    m = (da < 220) & ((pa - C) @ F_ > 0)
    pa, va, fa, ua, da = pa[m], va[m], fa[m], ua[m], da[m]
    if len(pa):
        s1 = np.cross(va, C - pa)
        s1 /= np.linalg.norm(s1, axis=1)[:, None] + 1e-6
        w = np.maximum(.011, da * .00035)
        Q_arrow.write(np.r_[pa, pa - va * .40], np.r_[s1 * w[:, None], s1 * (w * 3.2)[:, None]], np.r_[va * .52, va * .10], np.zeros(len(pa) * 2), np.zeros((len(pa) * 2, 3)))
        m = fa & (ua < 1)
        if m.any():
            n = m.sum()
            sz_ = np.maximum(.18, da[m] * .0026)
            Pf.append(pa[m] + va[m] * .5 - va[m] * (sz_ * .9)[:, None])
            Xf.append(s1[m] * (sz_ * .7)[:, None])
            Yf.append(-va[m] * (sz_ * 1.9)[:, None])
            Rf.append(np.arange(n) * .618 % 1)
            Kf.append(np.c_[np.ones(n), np.full(n, 1.1), st * 2 + np.arange(n) * .3])
    else:
        Q_arrow.write(np.zeros((0, 3)), 0, 0, np.zeros(0), np.zeros((0, 3)))
    Q_flame.write(*map(np.concatenate, (Pf, Xf, Yf, Rf, Kf)))
    # yerde süzülen sis (ilk bölüm)
    if t < Z.GECIS:
        rs = np.random.default_rng(4)
        n = 160
        pf = np.c_[HP0[0] + rs.uniform(-25, 25, n), HP0[1] + rs.uniform(-25, 45, n), np.zeros(n)]
        pf[:, 0] += st * .25
        pf[:, 2] = H(pf[:, 0], pf[:, 1]) + rs.uniform(.3, 1.4, n)
        s = rs.uniform(2.5, 5.5, n)
        an = rs.uniform(0, 6.28, n) + st * .03
        X, Y_ = R * np.cos(an)[:, None] + U * np.sin(an)[:, None], -R * np.sin(an)[:, None] + U * np.cos(an)[:, None]
        dd = np.linalg.norm(pf - C, axis=1)
        Q_fog.write(pf, X * s[:, None], Y_ * s[:, None], rs.random(n), np.c_[.10 * np.clip((dd - s) / 4, 0, 1), 0 * s, st + rs.random(n) * 9])
    else:
        Q_fog.write(np.zeros((0, 3)), 0, 0, np.zeros(0), np.zeros((0, 3)))
    # ---- lambalar: kameraya en yakın ateşler + meşaleler + patlama parlaması
    L = []
    for i in mm:
        g_ = min(1, (st - FT[i, 0]) / 1.0)
        L.append((FP[i] + v3(0, 0, .8 * FS[i]), 800 * FS[i] ** 2.1 * g_, .25 * FS[i], i))
    for i, p_ in tp:
        L.append((p_ + v3(0, 0, .2), 380., .1, i))
    for ti, pi, s_ in IMPACT:
        a = st - ti
        if 0 <= a < 1.2:
            L.append((pi + v3(0, 0, 1.6), (60000 * math.exp(-a / .13) + 5000 * math.exp(-a / .5)) * s_, .8, -1))
    L.sort(key=lambda x: -x[1] / (np.linalg.norm(x[0] - C - F_ * 6) ** 2 + 30))
    for j, (l, o) in enumerate(lamps):
        if j < len(L):
            p_, e, sr, i = L[j]
            fk = 1 + .18 * math.sin(t * 13 + i * 2.1) + .12 * math.sin(t * 23.7 + i * 1.3)
            o.location, l.energy, l.shadow_soft_size = p_, e * fk * (.15 + .85 * gece), sr
        else:
            l.energy = 0.


def handler(scene, dg=None):
    tf = scene.frame_current_final / Z.FPS
    pc, q, lens, ds, fs = CUR['shot']
    t0 = scene.frame_current / Z.FPS
    # aynı çekim içindeyse kamerayı alt karede ilerlet (kesmeyi bulanıklaştırma)
    if abs(tf - t0) > 1e-4:
        p2, q2, l2, _, _ = camera(tf)
        if np.linalg.norm(np.array(p2) - np.array(pc)) < 1.5:
            cam.location, cam.rotation_quaternion = Vector(p2), q2


# ================================================================ döngü
out = OPT['out']
os.makedirs(out, exist_ok=True)
if 'list' in OPT:
    frames = [int(x) for x in OPT['list'].split(',')]
else:
    a, b = (int(x) for x in OPT.get('frames', f'0-{Z.FRAMES - 1}').split('-'))
    frames = list(range(a, b + 1, int(OPT.get('step', 1))))
if 'resume' in OPT:
    frames = [f for f in frames if not os.path.exists(os.path.join(out, f'{f:04d}.png'))]
bpy.app.handlers.frame_change_pre.append(handler)
print('SAHNE', round(time.time() - t_start, 1), 'sn, nesne', len(bpy.data.objects), flush=True)
for f in frames:
    t1 = time.time()
    setup(f)
    sc.frame_set(f)
    t2 = time.time()
    r.filepath = os.path.join(out, f'{f:04d}.png')
    bpy.ops.render.render(write_still=True)
    print(f'KARE {f} kurulum {t2 - t1:.2f} render {time.time() - t2:.2f}', flush=True)
print('FILM BITTI', len(frames), 'kare', round(time.time() - t_start, 1), 'sn')
