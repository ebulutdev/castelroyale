# SON DİRENİŞ VE İNTİKAM — 54 sn'lik, kesmesiz tek plan film (film.py'nin sahnesi üzerine)
#   blender -b -P film.py -- --dunya=dunya.npz --out=klasör --kusatma=kusatma.npz [--frames=a-b] [--step=n] [--list=..] [--scale=100] [--samples=48] [--resume]
import bpy, sys, os, math, time
import numpy as np
from mathutils import Vector, Quaternion, Matrix
D = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, D)
import zaman2 as Z, asker as A, yapi as Y, malzeme as ML, doga as DG
from zaman2 import BAR, BEAT, bar, ss, S, film_t

OPT = dict(a[2:].split('=', 1) if '=' in a else (a[2:], '1') for a in sys.argv[sys.argv.index('--') + 1:] if a.startswith('--'))
_r = [dict(q[1]) for q in DG.ISIK]
_n = lambda i, **k: {**_r[i], **k}
DG.ISIK = [(0., _n(1, yag=.12, kar=.04, gece=.45)), (5., _n(2, yag=.30, kar=.16, gece=.65)), (9., _n(3, yag=.45, kar=.36)), (12.8, _n(4, yag=.55, kar=.55)), (17.5, _n(5, yag=.55, ex=1.15, k=.0012)),
           (22., _n(6, yag=.55, ex=1.22, k=.0013)), (30., _n(7, yag=.6, k=.0016)), (36., _n(7, yag=.7, k=.0020, moon=.75)), (44., _n(7, yag=.6, k=.0013, moon=.95)), (54., _n(7, yag=.6, k=.0011, moon=.95))]
W_ = np.load(OPT['dunya'])
W = {k: W_[k] for k in W_.files}
TH = W['TH']
KQ_ = np.load(OPT['kusatma'])
KQ = {k: KQ_[k] for k in KQ_.files}
NMAIN = len(W['kind'])
f0_ = int(W['F0'])
for a_, b_ in (('kind', 'kind'), ('king', 'king')):
    W[a_] = np.r_[W[a_], KQ[b_]]
for a_ in 'pycf':
    W[a_] = np.concatenate([W[a_], KQ[a_]], 1)
W['P0'], W['yaw0'] = np.r_[W['P0'], KQ['p'][0]], np.r_[W['yaw0'], KQ['y'][0]]
W['ph0'] = np.r_[W['ph0'], np.random.default_rng(4).random(len(KQ['kind']))]
W['hits'] = np.concatenate([W['hits'], KQ['hits']])
W['hits'] = W['hits'][np.argsort(W['hits'][:, 0])]
KOM, KOMA = KQ['kom'], float(KQ['koma'])
RING, EXT, STEP, BASE = 258.0, 430.0, 0.6, 15.0
CLIP = ['idle', 'walk', 'run', 'attack', 'slash', 'block', 'cheer', 'shoot', 'death', 'death2', 'hidle', 'gallop', 'hattack', 'hwalk']
KINDS = ['knight', 'arms', 'spear', 'archer', 'banner', 'torch', 'h_knight', 'h_spear', 'h_banner']
CI = {c: i for i, c in enumerate(CLIP)}
TAU = 2 * math.pi
hmap = W['h']
rng = np.random.default_rng(7)
t_start = time.time()


def H(x, y):
    x, y = np.atleast_1d(np.asarray(x, float)), np.atleast_1d(np.asarray(y, float))
    u, v = np.clip((x + EXT) / STEP, 0, hmap.shape[0] - 1.01), np.clip((y + EXT) / STEP, 0, hmap.shape[1] - 1.01)
    i, j = u.astype(int), v.astype(int)
    a, b = u - i, v - j
    return hmap[i, j] * (1 - a) * (1 - b) + hmap[i + 1, j] * a * (1 - b) + hmap[i, j + 1] * (1 - a) * b + hmap[i + 1, j + 1] * a * b


def L2(k, x, y):
    a = TH[k] + math.pi / 2
    c, s = math.cos(a), math.sin(a)
    return np.array((RING * math.cos(TH[k]) + c * x - s * y, RING * math.sin(TH[k]) + s * x + c * y))


def P3(k, x, y, z):
    """krallık yereli → dünya; z yerden yükseklik"""
    p = L2(k, x, y)
    return np.array((*p, max(float(H(*p)[0]), 0.) + z))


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
# ---- arazi + deniz
n = hmap.shape[0]
ax = np.linspace(-EXT, EXT, n)
attr = (W['road'], W['trod'], np.clip(W['sd'] / 50, -9, 9))
me = DG.grid_mesh('arazi', ax, ax, hmap, attr, DG.mat_ground())
obj(me, 'doga')
q = np.linspace(-1, 1, 420)
ax2 = np.sign(q) * np.abs(q) ** 2.6 * 5200 + q * 420
XX, YY = np.meshgrid(ax2, ax2, indexing='ij')
rr = np.hypot(XX, YY)
sdw = np.interp(np.arctan2(YY, XX), W['grid_a'], W['coast']) - rr
ins = (np.abs(XX) < EXT - 1) & (np.abs(YY) < EXT - 1)
iu, iv = np.clip(((XX + EXT) / STEP), 0, n - 1).astype(int), np.clip(((YY + EXT) / STEP), 0, n - 1).astype(int)
sdw = np.where(ins, W['sd'][iu, iv], sdw)
obj(DG.grid_mesh('deniz', ax2, ax2, np.zeros_like(XX), (0 * XX, 0 * XX, np.clip(sdw / 50, -9, 9)), DG.mat_sea()), 'doga')


# ---- gemi, anıt
def gemi():
    g = Y.G(80)
    nT, nU = 22, 9
    t, u = np.linspace(-1, 1, nT)[:, None], np.linspace(0, 1, nU)[None]
    wd = 3.1 * np.clip(1 - np.abs(t) ** 2.6, 0, 1) ** .7 + .05
    sheer = 2.2 + 2.4 * np.abs(t) ** 2.4
    keel = -1.5 + 2.6 * np.abs(t) ** 5
    for s in (-1, 1):
        x = s * wd * np.sin(u * math.pi / 2) ** .62
        z = keel + (sheer - keel) * u ** 1.5
        P = np.stack([x, t * 11.5 + 0 * u, z], -1)
        ix = np.arange(nT * nU).reshape(nT, nU)
        f = np.stack([ix[:-1, :-1], ix[1:, :-1], ix[1:, 1:], ix[:-1, 1:]], -1).reshape(-1, 4)
        g.add(P.reshape(-1, 3), f if s > 0 else f[:, ::-1], 'plank', np.stack([P[..., 1], P[..., 2]], -1))
        for i in range(nT - 1):
            g.beam(P[i, -1], P[i + 1, -1], .26)
    g.box((0, 0, 1.2), (2.6, 8.5, .08), 'plank')
    g.box((0, -8.2, 3.4), (2.3, 2.1, .9), 'plank')
    g.crenels((-2.1, -6.3), (2.1, -6.3), 4.3, w=.5, gap=.4, h=.5, t=.1, cap=False)
    g.beam((0, .8, 0), (0, .8, 17.5), .42)
    g.beam((-5.2, .8, 15.2), (5.2, .8, 15.2), .24)
    a, b = np.linspace(0, 1, 12)[:, None], np.linspace(-1, 1, 13)[None]
    P = np.stack([b * (4.9 - .5 * a), .8 + .3 + 1.9 * np.sin(a * math.pi * .85 + .15) * (1 - .55 * b ** 2), 15.0 - 9.6 * a + 0 * b], -1)
    ix = np.arange(12 * 13).reshape(12, 13)
    g.add(P.reshape(-1, 3), np.stack([ix[:-1, :-1], ix[:-1, 1:], ix[1:, 1:], ix[1:, :-1]], -1).reshape(-1, 4), 'cloth', np.stack([.5 - P[..., 0] / 6.6, .5 + (P[..., 2] - 10.2) / 6.6], -1))
    for x, y in ((-2.6, -4), (2.6, -4), (-2.4, 5), (2.4, 5), (0, 11)):
        g.beam((0, .8, 16.8), (x, y, 2.6), .05, 'rope')
    g.flag((0, .8, 17.5), 2.6)
    g.fire((0, -9.6, 5.2), .6)
    for s in (-1, 1):
        for i in range(7):
            g.rev([(.01, 0), (.42, .04), (.48, .10)], 'cloth', (0, 0), 10) if 0 else None
    return g.done()


def anit():
    g = Y.G(90)
    r = g.r
    for i in range(11):
        a = TAU * i / 11
        h = r.uniform(2.6, 4.6)
        R = Y.rz(a + r.uniform(-.2, .2)) @ A.eul(r.uniform(-.12, .12), r.uniform(-.14, .14), 0)
        g.box((math.cos(a) * 7.2, math.sin(a) * 7.2, h * .8 - .4), (.42, .95, h * .9), 'trim', R=R, taper=.72)
    g.box((0, 0, .3), (2.6, 2.6, .5), 'stone')
    g.box((0, 0, 5.6), (1.25, .85, 5.4), 'trim', taper=.55, R=A.eul(.03, .05, .3))
    for k in range(8):
        a = TAU * k / 8
        g.brazier((math.cos(a) * 4.6, math.sin(a) * 4.6, .0), .8)
    return g.done()


# ---- yapılar
BLD = {'hat_kapisi': Y.hat_kapisi, 'ates': Y.ates_kulesi, 'mancinik_k': Y.mancinik_kulesi, 'cift': Y.cift_kule, 'okcu': Y.okcu_kulesi, 'sur_10': lambda: Y.hat_suru(11.2),
       'sur_9': lambda: Y.hat_suru(11.2), 'sur_8': lambda: Y.hat_suru(9.6), 'kusatma': Y.kusatma_mancinigi, 'otag': lambda: Y.cadir(1.0, True), 'kazik': lambda: Y.kazik_hatti(13),
       'cadir': lambda: Y.cadir(1.0), 'fener': Y.fener_kulesi, 'ev_0': lambda: Y.ev(0), 'ev_1': lambda: Y.ev(1), 'ev_2': lambda: Y.ev(2)}
cache = {}
flags, fires, posts = [], [], []        # (konum, boy, k) · (konum, boy, t0, t1) · (konum, açı, k)
bobj = []


def place(key, g, x, y, z, a, k):
    if key not in cache:
        cache[key] = (ML.build_mesh(key, g, m_yp), g['flags'], g['fires'], g['posts'])
    me, fl, fi, po = cache[key]
    o = obj(me, 'yapi', (x, y, z), a, color=KC[k])
    c, s = math.cos(a), math.sin(a)
    w = lambda p: np.array((x + c * p[0] - s * p[1], y + s * p[0] + c * p[1], z + p[2]))
    flags.extend((w(p), h, k) for p, h, _ in fl)
    i0 = len(fires)
    fires.extend([w(p), sz, -1e9, 1e9] for p, sz in fi)
    posts.extend((w(p), a + q, k) for p, q in po)
    return o, (i0, len(fires))


for t, (x, y, z, a, k) in zip(W['btype'], W['b']):
    k = int(k)
    if k == 0 and t in ('kusatma', 'cadir', 'kazik', 'otag'):
        q_ = np.array((x, y)) - L2(0, 0, 0)
        if q_ @ np.array((math.cos(TH[0] + math.pi / 2), math.sin(TH[0] + math.pi / 2))) < 2:
            continue
    if k == 1 and t == 'kusatma' and abs((np.array((x, y)) - L2(1, 20, 91))).max() < 3:
        continue                        # kamera yolunu kesen mancınık
    key = f'kale{k}' if t == 'kale' else str(t)
    g = None if key in cache else (Y.kale(k) if t == 'kale' else BLD[str(t)]())
    o, fr = place(key, g, x, y, z - .05, a, k)
    bobj.append((str(t), k, o, np.array((x, y, z)), a, fr))
def dort_kemer():
    """İmparatorluk yolunun üstünde dört yana açık kemerli kule"""
    g = Y.G(95)
    for sx in (-1, 1):
        for sy in (-1, 1):
            g.box((sx * 7.6, sy * 7.6, 6.2), (2.3, 2.3, 7.4), 'stone', off=sx + 3 * sy)
            g.box((sx * 7.6, sy * 7.6, .3), (2.7, 2.7, 1.3), 'trim')
            g.box((sx * 7.6, sy * 7.6, 8.9), (2.5, 2.5, .22), 'trim')
            for a in (0, 1):
                g.torch((sx * 5.25, sy * 7.6, 4.6) if a else (sx * 7.6, sy * 5.25, 4.6), (math.pi if sx > 0 else 0) if a else (-math.pi / 2 if sy > 0 else math.pi / 2))
    n = 15
    for q in range(4):
        with g.push((0, 0, 0), q * math.pi / 2):
            for i in range(n):                          # kemer taşları
                t = math.pi * (i + .5) / n
                R = np.array([[math.cos(t), 0, -math.sin(t)], [0, 1, 0], [math.sin(t), 0, math.cos(t)]])
                g.box((math.cos(t) * 5.75, 7.6, 9.1 + math.sin(t) * 5.75), (.48, 2.35, 6.3 * math.pi / n / 2), 'trim', R=R)
                x0, x1 = math.cos(t - math.pi / n / 2) * 6.2, math.cos(t + math.pi / n / 2) * 6.2
                z = 9.1 + math.sin(t) * 6.15
                g.box(((x0 + x1) / 2, 7.6, (z + 17.2) / 2), (abs(x0 - x1) / 2, 2.25, (17.2 - z) / 2), 'stone', off=i)
            g.box((8.1, 7.6, 13.4), (1.9, 2.25, 3.8), 'stone')
            g.box((-8.1, 7.6, 13.4), (1.9, 2.25, 3.8), 'stone')
            g.box((0, 9.2, 17.4), (9.9, .95, .28), 'trim')
            g.crenels((-9.6, 9.6), (9.6, 9.6), 17.6)
            g.banner((8.0, 9.9, 15.6), math.pi / 2, 2.2, 7.0)
            g.banner((-8.0, 9.9, 15.6), math.pi / 2, 2.2, 7.0)
            for x in (-4, 0, 4):
                g.post((x, 8.3, 17.6), 0)
    g.box((0, 0, 17.3), (9.4, 9.4, .3), 'plank')
    with g.push((0, 0, 17.4)):
        g.tower((0, 0), 4.2, 9.5, 9.5, 24, batter=.3)
    return g


dk = dort_kemer()
for i_, (m_, v_) in enumerate(zip(dk.M, dk.V)):          # orta kule yalnız tavanın üstünde
    pass
dk = dk.done()
zm = dk['V'][dk['F'], 2].max(1)
rr_ = np.hypot(dk['V'][dk['F'], 0].mean(1), dk['V'][dk['F'], 1].mean(1))
ok_ = ~((rr_ < 5.5) & (zm < 17.2))
dk['F'], dk['M'] = dk['F'][ok_], np.asarray(dk['M'])[ok_]
p_ = L2(1, 0, 102)
place('dortkemer', dk, *p_, float(H(*p_)[0]) - .1, TH[1] + math.pi / 2, 1)
# iki ordunun arasında sekiz krallığın sancakları yan yana dikili
sg_ = Y.G(97)
sg_.beam((0, 0, -.4), (0, 0, 6.4), .13)
sg_.beam((-.35, 0, .05), (.35, 0, .05), .3, 'stone')
sg_.box((0, 0, .1), (.42, .42, .28), 'stone')
sg_.rev([(.02, 6.4), (.13, 6.5), (.17, 6.7), (.02, 7.1)], 'gold', (0, 0), 10)
sg_.flag((0, 0, 6.3), 3.6)
sg_ = sg_.done()
mg_ = Y.G(98)
mg_.brazier((0, 0, 0), .62)
mg_ = mg_.done()
for i_, k_ in enumerate((5, 3, 6, 0, 4, 7, 1, 2)):
    p_ = L2(1, -56.5 + 2.35 * i_, 138.2 - .4 * (i_ % 2))
    place('sancakdirek', sg_, *p_, float(H(*p_)[0]), TH[1] + math.pi / 2, k_)
    if i_ % 2:
        p_ = L2(1, -55.3 + 2.35 * i_, 139.6)
        place('mangal_', mg_, *p_, float(H(*p_)[0]), 0., k_)
place('anit', anit(), 0, 0, float(H(0, 0)[0]) - .2, 0, 0)
gm = gemi()
ships = []
for j, m in enumerate(W['mids']):
    for i in range(3):
        a = m + (i - 1) * .085 + .02
        r = float(np.interp(a if a < math.pi else a - TAU, W['grid_a'], W['coast'])) + 26 + 16 * (i % 2)
        kk = int(np.argmin(np.abs((TH - a + math.pi) % TAU - math.pi)))
        ships.append(place('gemi', gm, math.cos(a) * r, math.sin(a) * r, .1, a + math.pi / 2 + .5 * (i - 1), kk)[0])
for i in range(5):              # açılış çekimindeki donanma
    a = TH[0] + (i - 2) * .05 + .03
    r = 395 + 26 * ((i * 2) % 5)
    ships.append(place('gemi', gm, math.cos(a) * r, math.sin(a) * r, .1, a + math.pi / 2 + .25, 0)[0])
NFIX = len(fires)
print('yapı', len(bobj), 'bayrak', len(flags), 'ateş', len(fires), 'nöbetçi', len(posts), round(time.time() - t_start), 'sn', flush=True)

# kameranın omzundan baktığı sur: sıkı okçu hattı
_q = min((p for p in posts if p[2] == 5), key=lambda v: np.hypot(*(v[0][:2] - L2(5, 16, 72))))
_s = np.array((*(L2(5, 1, 0) - L2(5, 0, 0)), 0))
_x = float((_q[0][:2] - L2(5, 0, 0)) @ _s[:2])
posts += [(_q[0] + _s * (x - _x), _q[1], 5) for x in np.arange(10.6, 20.6, 1.25) if abs(x - _x) > .6]
# ---- ağaçlar, kayalar
lf = DG.mat_leaf('d_igne', (.012, .028, .012), (.040, .066, .024))
cams = [DG.conifer(i, [ML.M['timber'], lf]) for i in range(4)]
for x, y, z, s, a, i in W['trees']:
    q_ = np.array((x, y)) - L2(0, 0, 0)
    u_ = np.array((math.cos(TH[0] + math.pi / 2), math.sin(TH[0] + math.pi / 2)))
    xl, yl = q_ @ u_, q_ @ np.array((-u_[1], u_[0]))
    if -175 < xl < -40 and 25 < yl < 125:               # destek ordusunun indiği yamaç açık
        continue
    obj(cams[int(i)], 'doga', (x, y, z), a, s)
rm = DG.mat_rock()
rks = [DG.rockmesh(i, rm) for i in range(4)]
for x, y, z, s, a, i in W['rocks']:
    obj(rks[int(i)], 'doga', (x, y, z), a, (s, s * .9, s))

# ================================================================ askerler
BODY = {}
for kd in KINDS:
    BODY[kd] = A.rider(kd[2:]) if kd.startswith('h_') else A.human(kd)
BIN = {c: 16 for c in CLIP}
BIN.update(idle=12, hidle=10, attack=20, slash=20, block=10, death=22, death2=22, shoot=24, hattack=18)
POSEC, MESHC, HANDC = {}, {}, {}


def phase(c, i):
    nm = CLIP[c]
    return i / BIN[nm] if nm in A.LOOPS else i / (BIN[nm] - 1)


def cmesh(kd, c, i):
    key = (kd, c, i)
    if key not in MESHC:
        b = BODY[KINDS[kd]]
        V = A.skin(b, A.CLIPS[CLIP[c]](phase(c, i), KINDS[kd].replace('h_', '')))
        MESHC[key] = ML.to_mesh(f'a{kd}_{c}_{i}', V, b['F'], b['M'], m_as, b['V'], b['UV'])
    return MESHC[key]


def chand(kd, c, i):
    key = (kd, c, i)
    if key not in HANDC:
        HANDC[key] = A.hand(A.CLIPS[CLIP[c]](phase(c, i), KINDS[kd].replace('h_', '')))
    return HANDC[key]


NU = len(W['kind'])
NP = len(posts)
ukind = np.r_[W['kind'], np.full(NP, KINDS.index('archer'))]
uking = np.r_[W['king'], np.array([p[2] for p in posts], int)]
ppos = np.array([p[0] for p in posts])
pyaw = np.array([p[1] for p in posts])
p0z = np.c_[W['P0'], H(W['P0'][:, 0], W['P0'][:, 1])]
units = []
for i in range(NU + NP):
    o = bpy.data.objects.new('u', cmesh(int(ukind[i]), CI['hidle'] if KINDS[ukind[i]][:2] == 'h_' else 0, 0))
    o.color = KC[int(uking[i])]
    o.scale = (1.0 + .05 * math.sin(i * 12.9),) * 3
    coll('asker').objects.link(o)
    units.append(o)
for i in range(NU):
    units[i].location, units[i].rotation_euler.z = p0z[i], W['yaw0'][i]
for i in range(NP):
    units[NU + i].location, units[NU + i].rotation_euler.z = ppos[i], pyaw[i]
F0 = int(W['F0'])
NFS = len(W['p'])
DST = np.flatnonzero(np.r_[np.zeros(NMAIN, bool), KQ['rol'] == 1])
STG = np.flatnonzero(np.r_[np.zeros(NMAIN, bool), KQ['rol'] != 1])
RELS = set(DST.tolist())
moving = np.abs(W['p'][-1] - W['P0']).max(1) > .01


def sim(t):
    """t: simülasyon saniyesi → konum, yön, klip, faz (NU)"""
    f = t * 30 - F0
    if f <= 0:
        return W['P0'], W['yaw0'], None, None
    f = min(f, NFS - 1.001)
    i = int(f)
    w = f - i
    y0, y1 = W['y'][i], W['y'][i + 1]
    return W['p'][i] * (1 - w) + W['p'][i + 1] * w, y0 + ((y1 - y0 + math.pi) % TAU - math.pi) * w, W['c'][i], W['f'][i] + np.where(np.abs(W['f'][i + 1] - W['f'][i]) < .4, (W['f'][i + 1] - W['f'][i]) * w, 0)


PHG = np.r_[W['ph0'], rng.random(NP)]
cavm = np.array([KINDS[k][:2] == 'h_' for k in ukind])
archm = ukind == KINDS.index('archer')
CHEER = {}

# ---- sancak kumaşları
FN = 20


def flagmesh(i):
    n, m = 18, 9
    u, v = np.linspace(0, 1, n)[:, None], np.linspace(0, 1, m)[None]
    ph = TAU * i / FN
    w = .20 * u ** .8 * np.sin(u * 8.5 - ph + v * .9) + .07 * u * np.sin(u * 17 - 2 * ph + v * 2)
    dr = -.16 * u ** 1.6 + .02 * np.sin(u * 8 - ph)
    tail = .22 * np.where(u > .8, (u - .8) / .2, 0) * (1 - np.abs(v * 2 - 1))
    P = np.stack([u * 1.75 * (1 - .05 * np.sin(ph)) - tail, w, -v * 1.12 * (1 - .10 * u) + dr], -1)
    ix = np.arange(n * m).reshape(n, m)
    f = np.stack([ix[:-1, :-1], ix[1:, :-1], ix[1:, 1:], ix[:-1, 1:]], -1).reshape(-1, 4)
    uv = np.stack([u * 1.55 - .28 + 0 * v, 1.06 - v * 1.12 + 0 * u], -1).reshape(-1, 2)
    return ML.to_mesh(f'sancak{i}', P.reshape(-1, 3), f, np.zeros(len(f)), [ML.M['b_cloth']], None, uv, smooth=True, sharp=0)


FM = [flagmesh(i) for i in range(FN)]
WIND = np.array((.86, .51, 0.))
WA = math.atan2(WIND[1], WIND[0])
fobj = []
r_ = np.random.default_rng(8)
for q_ in fires[:NFIX]:                         # kulelerde meşaleler sırayla yanar
    a_ = math.atan2(q_[0][1], q_[0][0])
    q_[2] = max(q_[2], .8 + 8.5 * abs((a_ - TH[1] + math.pi) % TAU - math.pi) / math.pi + r_.uniform(0, 3.2))
for i, (p, h, k) in enumerate(flags):
    o = obj(FM[0], 'bayrak', p, WA + rng.normal(0, .12), h / 1.5, KC[k])
    fobj.append((o, rng.random()))
ban = [i for i in range(NU) if 'banner' in KINDS[ukind[i]]]
bobjs = {}
for i in ban:
    o = bpy.data.objects.new('sancak', FM[0])
    o.color = KC[int(uking[i])]
    o.parent = units[i]
    coll('bayrak').objects.link(o)
    bobjs[i] = (o, rng.random())
torchers = np.array([i for i in range(NU) if KINDS[ukind[i]] == 'torch'])
print('birlik', len(units), 'sancaktar', len(ban), round(time.time() - t_start), 'sn', flush=True)

# ================================================================ son komutan: sancağı toprağa saplar
g = Y.G(44)
for i in range(190):
    an, q = g.r.uniform(0, TAU), 3.1 * g.r.uniform(0, 1) ** .6
    s_ = g.r.uniform(.10, .34) * (1.25 if q < 1.2 else 1)
    g.box((math.cos(an) * q, math.sin(an) * q, .85 * (1 - (q / 3.3) ** 2) - s_ * .45), (s_, s_ * g.r.uniform(.55, .95), s_ * g.r.uniform(.4, .7)), 'stone', R=A.eul(*g.r.uniform(-.55, .55, 2), g.r.uniform(0, 3)), taper=g.r.uniform(.6, 1.), off=i)
kz = float(H(*KOM)[0])
moloz = obj(ML.build_mesh('moloz', g.done(), m_yp), 'savas', (*KOM, kz), KOMA, color=KC[0])
KB, sb_ = A.human('knight'), A.human('banner')               # tam zırhlı şövalye; kılıcı yerine sancak direği


def _elde(m):
    w = m['W'][:, A.BI['wrR']] > .99
    uz = np.linalg.norm(m['V'] - np.array(A.REST['wrR']) - (0, 0, -.05), axis=1) > .13
    return w, uz


w_, uz_ = _elde(KB)
F_k = ~(w_[KB['F']].all(1) & uz_[KB['F']].any(1))
w2, uz2 = _elde(sb_)
F_b = w2[sb_['F']].all(1) & uz2[sb_['F']].any(1)
nv = len(KB['V'])
KB = dict(V=np.r_[KB['V'], sb_['V']], W=np.r_[KB['W'], sb_['W']], UV=np.r_[KB['UV'], sb_['UV']], F=np.r_[KB['F'][F_k], sb_['F'][F_b] + nv], M=np.r_[KB['M'][F_k], sb_['M'][F_b]])
KCK = (KC[0][0] * .30, KC[0][1] * .42, KC[0][2] * .85, KC[0][3])
kom_me = ML.to_mesh('komutan', A.skin(KB, A.CLIPS['idle'](0, 'banner')), KB['F'], KB['M'], m_as, KB['V'], KB['UV'])
kom_o = obj(kom_me, 'savas', (*KOM, kz + .95), KOMA, 1.12, KCK)


def yirtik(i):
    """Yıpranmış sancak: uçları lime lime, delikli"""
    me = flagmesh(i)
    import bmesh
    bm = bmesh.new()
    bm.from_mesh(me)
    bm.faces.ensure_lookup_table()
    r_ = np.random.default_rng(3)
    nz = r_.random((17, 8))
    kes = [f for f in bm.faces if (f.index // 8 > 10 + 6 * math.sin(f.index % 8 * 2.4 + 1) ** 2) or (nz[f.index // 8, f.index % 8] > .955 and f.index // 8 > 3)]
    bmesh.ops.delete(bm, geom=kes, context='FACES')
    bm.to_mesh(me)
    bm.free()
    return me


KF = [yirtik(i) for i in range(FN)]
kom_f = bpy.data.objects.new('komutan_sancak', KF[0])
kom_f.color = KCK
kom_f.parent = kom_o
kom_f.scale = (1.25,) * 3
coll('bayrak').objects.link(kom_f)


def kom_poz(t):
    """36.6'ya dek yorgun · kaldırır · DIKIS anında saplar · nefes nefese bekler · 44'te doğrulur"""
    amb = Z.AMB(t)
    b = math.sin(amb * 3.4)
    yor = A.Pose(spine=(.20 + .02 * b, 0, 0), chest=(.16 + .03 * b, 0, .08), head=(.26, 0, .05), capeU=(.12, 0, 0), capeL=(.10 + .06 * math.sin(amb * 2.1), 0, 0))
    A.legs(yor, (.16, 0, 0, .18), (-.14, 0, 0, .19), .90 + .006 * b)
    A.carry(yor, 'banner', b)
    kal = A.Pose(spine=(-.10, 0, -.12), chest=(-.10, 0, -.10), head=(-.16, 0, 0), capeU=(.2, 0, 0), capeL=(.25, 0, 0))
    A.legs(kal, (.20, 0, 0, .18), (-.16, 0, 0, .19), .955)
    A.arm(kal, 'R', 1.75, .18, el=1.0, wr=0)
    A.arm(kal, 'L', 1.30, -.05, z=.35, el=1.05)
    kal['dirwrR'] = (.04, .02, 1.)
    sap = A.Pose(spine=(.34, 0, .06), chest=(.24, 0, .05), head=(.10, 0, 0), capeU=(.35, 0, 0), capeL=(.45, 0, 0))
    A.legs(sap, (.26, 0, 0, .20), (-.22, 0, 0, .20), .82)
    A.arm(sap, 'R', .62, .16, el=1.12, wr=-.1)
    A.arm(sap, 'L', .72, -.02, z=.3, el=1.1)
    sap['dirwrR'] = (.02, .03, 1.)
    dur = A.Pose(spine=(.05 + .015 * b, 0, 0), chest=(.03 + .02 * b, 0, .04), head=(-.02, 0, .05 * math.sin(amb * .9)), capeU=(.10, 0, 0), capeL=(.12 + .09 * math.sin(amb * 2.3), 0, 0))
    A.legs(dur, (.12, 0, 0, .19), (-.12, 0, 0, .20), .935 + .004 * b)
    A.carry(dur, 'banner', b)
    bak = dur.mix(A.Pose(dur, head=(-.10, 0, .95), chest=(-.02, 0, .35)), float(ss(44.3, 45.1, t)) * (1 - float(ss(48.5, 50, t))))
    D_ = Z.DIKIS
    return A.keys(t, (D_ - 1.7, yor), (D_ - .55, kal), (D_ - .28, kal), (D_, sap), (D_ + .7, sap), (D_ + 1.9, dur), (44.2, dur), (44.21, bak))


# ================================================================ mancınıklar, gülleler, yıkım
arm_g = ML.build_mesh('kol', Y.mancinik_kolu(1.0), m_yp)
cats = []           # (krallık, kol nesnesi, eksen konumu, açı, ölçek, yerel x, yerde mi)
for t, k, o, p, a, fr in bobj:
    if t in ('mancinik_k', 'kusatma'):
        s = .95 if t == 'mancinik_k' else 1.15
        piv = p + np.array((0, 0, 5.2 * s + (9.5 if t == 'mancinik_k' else 0)))
        ob = obj(arm_g, 'savas', piv, a, s, KC[k])
        ob.rotation_mode = 'QUATERNION'
        loc = np.array((math.cos(a), math.sin(a))) @ (p[:2] - L2(k, 0, 0))
        cats.append(dict(k=k, ob=ob, piv=piv, a=a, s=s, x=float(loc), yer=t == 'kusatma', shots=[]))


def arm_angle(c, t):
    """kurulu: uzun uç yerde (-y, aşağı) → atış: öne doğru savrulur"""
    ang = .72
    for t0 in c['shots']:
        u = t - t0
        if u < -1.6 or u > 1e3:
            continue
        if u < 0:
            ang = .72
        elif u < .34:
            ang = .72 - 2.75 * (u / .34) ** 1.9
        else:
            e = u - .34
            ang = -2.03 - .30 * math.exp(-e * 1.5) * math.sin(e * 7) if e < 3.0 else -2.03 + 2.75 * ss(3.0, 5.5, e)
    return ang


def tip(c, ang):
    v = np.array((0, -6.3 * c['s'], 0))
    y, z = v[1] * math.cos(ang), v[1] * math.sin(ang)
    ca, sa = math.cos(c['a']), math.sin(c['a'])
    return c['piv'] + np.array((-sa * y, ca * y, z))


find = lambda t, k, sg: next(b for b in bobj if b[0] == t and b[1] == k and np.sign((b[3][:2] - L2(k, 0, 0)) @ np.array((math.cos(b[4]), math.sin(b[4])))) == sg)
BALLS = []          # (t0, t1, p0, p1, yay, iz boyu, tür)
REL = .25           # kol başladıktan ne kadar sonra gülle ayrılır


def fire_at(c, t1, p1, fly, rise=.22, hero=False):
    t0 = t1 - fly
    c['shots'].append(t0 - REL)
    p0 = tip(c, .72 - 2.75 * (REL / .34) ** 1.9)
    BALLS.append(dict(t0=t0, t1=t1, p0=p0, p1=np.asarray(p1, float), rise=rise * np.linalg.norm(np.asarray(p1)[:2] - p0[:2]), hero=hero, k=c['k']))
    return BALLS[-1]


def ball_at(b, t):
    s = np.clip((np.asarray(t, float) - b['t0']) / (b['t1'] - b['t0']), 0, 1)
    return b['p0'] + (b['p1'] - b['p0']) * s[..., None] + np.array((0, 0, 1.)) * (4 * b['rise'] * s * (1 - s))[..., None]


# yıkılacak kuleler: (tür, krallık, taraf, an) — anlar tam vuruşta
wedge_c = {}
CH = []             # (nesne, başlangıç konumu, hız, eksen, dönüş, gecikme, yere değme süresi, t0, yavaşlık)


def wedge(r0, r1, da, h, seed):
    key = (round(r0, 2), round(r1, 2), round(da, 3), round(h, 2), seed)
    if key not in wedge_c:
        g = Y.G(seed)
        j = g.r.normal(0, .07, (2, 2, 3, 3))
        a = np.array((-da / 2, 0, da / 2))
        V = np.array([[[(r * math.cos(t), r * math.sin(t), z * h / 2) for t in a] for z in (-1, 1)] for r in (r0, r1)]) + j
        c = np.array(((r0 + r1) / 2, 0, 0))
        V = (V - c).reshape(-1, 3)
        ix = np.arange(12).reshape(2, 2, 3)
        f = []
        for i in range(2):
            f += [(ix[1, 0, i], ix[1, 0, i + 1], ix[1, 1, i + 1], ix[1, 1, i]), (ix[0, 0, i + 1], ix[0, 0, i], ix[0, 1, i], ix[0, 1, i + 1]),
                  (ix[0, 1, i], ix[1, 1, i], ix[1, 1, i + 1], ix[0, 1, i + 1]), (ix[0, 0, i + 1], ix[1, 0, i + 1], ix[1, 0, i], ix[0, 0, i])]
        f += [(ix[0, 0, 0], ix[1, 0, 0], ix[1, 1, 0], ix[0, 1, 0]), (ix[1, 0, 2], ix[0, 0, 2], ix[0, 1, 2], ix[1, 1, 2])]
        uv = np.stack([np.arctan2(V[:, 1], V[:, 0] + c[0]) * r1 + seed, V[:, 2] + seed * 1.7], -1)
        g.add(V, f, 'stone', uv)
        wedge_c[key] = ML.build_mesh('parca', g.done(), m_yp)
    return wedge_c[key]


def destroy(t, k, sg, at, frm, slow=1.0, r=3.6, h=13.0, z0=3.6):
    """Kuleyi gerçek taş bloklara böler; isabet noktasından saçılır, üst kısım çöker"""
    b = find(t, k, sg)
    o, p, a = b[2], b[3], b[4]
    g = Y.G(5)
    prof = np.array([(r + 1.3, -2.5), (r + .45, 1.2), (r, z0)])
    g.rev(prof, 'stone', (0, 0), 26)
    for i in range(26):                  # kırık üst kenar
        hh = g.r.uniform(.1, 2.3)
        with g.push((0, 0, 0), TAU * i / 26):
            g.box((r - .45, 0, z0 + hh / 2 - .2), (.45, r * TAU / 54, hh / 2 + .2), 'stone', off=i)
    for i in range(46):
        an, q = g.r.uniform(0, TAU), r * g.r.uniform(.2, 1.9)
        s = g.r.uniform(.2, .55)
        g.box((math.cos(an) * q, math.sin(an) * q, (z0 - .6 if q < r - 1 else .2) + g.r.uniform(0, .5)), (s, s * .8, s * .6), 'stone', R=A.eul(*g.r.uniform(-1, 1, 3)))
    for i in range(9):
        an = g.r.uniform(0, TAU)
        g.beam((math.cos(an) * 1.5, math.sin(an) * 1.5, z0 - .5), (math.cos(an + .8) * 3.8, math.sin(an + .8) * 3.8, z0 + g.r.uniform(.5, 3)), .26)
    st = obj(ML.build_mesh('kutuk', g.done(), m_yp), 'savas', p, a, color=KC[k])
    d = p[:2] - np.asarray(frm)[:2]
    d /= np.linalg.norm(d)
    imp = np.array((*(p[:2] - d * r), p[2] + h * .62))
    rs = np.random.default_rng(int(at * 10))
    ns, rows = 15, int((h + 2 - z0) / .85)
    ids = []
    for i in range(rows):
        for j in range(ns):
            an = TAU * (j + .5 * (i % 2)) / ns + a
            z = z0 + (i + .5) * .85
            c = p + np.array((math.cos(an) * (r - .42), math.sin(an) * (r - .42), z))
            ob = obj(wedge(r - .85, r + (.3 if z > h - .4 else 0), TAU / ns * .985, .84, (i * 5 + j) % 6), 'savas', c, 0, color=KC[k])
            ob.rotation_mode = 'QUATERNION'
            aw = c - imp
            near = math.exp(-np.linalg.norm(aw) / 3.4)
            v = aw / max(np.linalg.norm(aw), .3) * (1.5 + 16 * near) * rs.uniform(.6, 1.25) + np.array((*d, 0)) * (2.2 + 15 * near) + np.array((0, 0, 1.)) * (rs.uniform(-.5, 1.5) + 6.5 * near) + rs.normal(0, .8, 3)
            dl = (1 - near) * .55 * rs.uniform(.3, 1) + .05 * (1 - near) * i / rows
            zg = float(H(c[0], c[1])[0]) + .3
            tl = (v[2] + math.sqrt(max(v[2] ** 2 + 2 * 9.8 * (c[2] - zg), 0))) / 9.8
            axs = rs.normal(size=3)
            CH.append((ob, c, v, Vector(axs).normalized(), rs.uniform(1.5, 7), dl, tl, at, slow, Quaternion((0, 0, 1), an)))
            ids.append(ob)
    i0, i1 = b[5]
    for i in range(i0, i1):
        fires[i][3] = at
    fl = [q for q in fobj if np.linalg.norm(np.array(q[0].location)[:2] - p[:2]) < r + .5]
    DEST.append(dict(at=at, whole=[o] + [q[0] for q in fl], still=[st] + ids, p=p, imp=imp, slow=slow))
    for i in range(NU, NU + NP):
        if np.linalg.norm(ppos[i - NU][:2] - p[:2]) < r + 1:
            DEST[-1]['whole'].append(units[i])
    for dx, dy, dz, s in ((.5, .3, z0, 2.4), (-1.6, 1., z0 - .4, 1.6), (4.4, -1.5, .1, 1.5), (-3.6, -3.2, .1, 1.2)):
        fires.append([p + np.array((dx, dy, dz)), s, at + .25, 1e9])
    return imp


DEST = []
near_cat = lambda k, sg, yer=True: min((c for c in cats if c['k'] == k and c['yer'] == yer), key=lambda c: abs(c['x'] - sg * (20 if yer else 43)))
TA = S(Z.ISABET)
hc = near_cat(1, 1)
imp = destroy('ates', 0, -1, TA, hc['piv'], slow=1.0)
d_ = imp[:2] - hc['piv'][:2]                    # kahraman mancınık hedefine döner
hc['a'] = math.atan2(d_[1], d_[0]) - math.pi / 2
for b_ in bobj:
    if b_[0] == 'kusatma' and np.hypot(*(b_[3][:2] - hc['piv'][:2])) < 1:
        b_[2].rotation_euler.z = hc['a']
HERO = fire_at(hc, TA, imp, TA - Z.SAVAS, .20, True)
c2 = near_cat(7, -1)
TB = S(33.0)
fire_at(c2, TB, destroy('ates', 7, 1, TB, near_cat(6, 1)['piv']), 2.6, .24, True)
# yaylım: her yarım ölçüde birkaç mancınık; gülleler kule önlerine ve meydana düşer
IMPACT = []
r2 = np.random.default_rng(3)
tb = Z.SAVAS + 2.0
last = {}
j = 0
while tb < S(52.):
    for _ in range(2 + (j % 2)):
        free = [c for c in cats if not c['shots'] or min(abs(tb - 2.8 - q) for q in c['shots']) > 6.5]
        if not free:
            break
        c = free[r2.integers(len(free))]
        k2 = (c['k'] + r2.choice((2, 3, 4, 5, 6))) % 8 if j % 3 else (c['k'] + r2.choice((1, 7))) % 8
        tg = P3(k2, r2.uniform(-55, 55), r2.uniform(76, 100), .2) if r2.random() < .55 else np.array((*(L2(k2, r2.uniform(-40, 40), r2.uniform(150, 200))), 0))
        tg[2] = float(H(tg[0], tg[1])[0]) + .1
        if np.hypot(*(tg[:2] - KOM)) < 48 or np.hypot(*(tg[:2] - L2(0, -30, 150))) < 22:
            continue
        fire_at(c, tb, tg, r2.uniform(2.5, 3.2), r2.uniform(.20, .30))
        IMPACT.append((tb, tg))
        fires.append([tg, r2.uniform(.9, 1.7), tb + .1, 1e9])
    tb += BEAT * 2.0
    j += 1
for t_, x_, y_ in ((47.6, 12, 14), (48.9, -2, 25), (49.8, 20, 24), (50.8, 8, 34), (51.6, -20, 34)):     # intikam: kendi mancınıklarımız düşman hattını döver
    c = min((c for c in cats if c['k'] == 0 and not c['yer'] or c['k'] == 7), key=lambda c: len(c['shots']) + .01 * abs(c['x']))
    tg = P3(0, -24 + x_, 90 + y_, .1)
    fire_at(c, S(t_), tg, 2.4, .34)
    IMPACT.append((S(t_), tg))
    fires.append([tg, 1.5, S(t_) + .1, 1e9])
ball_me = DG.rockmesh(77, ML.M['coal'])
bobs = [obj(ball_me, 'savas', (0, 0, -50), 0, .62 if b['hero'] else .5) for b in BALLS]
print('mancınık', len(cats), 'gülle', len(BALLS), 'yıkım parçası', len(CH), round(time.time() - t_start), 'sn', flush=True)

# ================================================================ oklar
AR = []
r3 = np.random.default_rng(11)
srcA = np.flatnonzero((W['kind'][:NMAIN] == KINDS.index('archer')))
srcT = NU + np.arange(NP)
for b in range(0, 19):
    tr = Z.SAVAS + b * BAR / 2
    if b < 4:
        s = r3.choice(srcA, 420, replace=False)
        p0 = p0z[s] + (0, 0, 1.55)
        tgk = uking[s]
        rad = np.interp(b, [0, 4], [78, 52])
        an = TH[tgk] + r3.normal(0, .55, len(s)) + r3.choice((0, math.pi, .9, -.9), len(s))
        p1 = np.stack([np.cos(an) * rad * r3.uniform(.5, 1.2, len(s)), np.sin(an) * rad * r3.uniform(.5, 1.2, len(s)), 0 * an], -1)
        AR.append(np.c_[p0, p1, tr + r3.uniform(-.03, .16, len(s)), r3.uniform(2.3, 3.0, len(s)), r3.random(len(s)) < .35, r3.uniform(.22, .34, len(s))])
    s = r3.choice(srcT, 300, replace=False)
    p0 = ppos[s - NU] + (0, 0, 1.5)
    an = TH[uking[s]] + r3.normal(0, .28, len(s))
    rad = r3.uniform(48, 112, len(s))
    p1 = np.stack([np.cos(an) * rad, np.sin(an) * rad, 0 * an], -1)
    AR.append(np.c_[p0, p1, tr + r3.uniform(-.03, .22, len(s)), np.linalg.norm(p1[:, :2] - p0[:, :2], axis=1) / r3.uniform(44, 54, len(s)), r3.random(len(s)) < .45, r3.uniform(.05, .12, len(s))])
AR = np.concatenate(AR)
AR = AR[np.hypot(AR[:, 3] - KOM[0], AR[:, 4] - KOM[1]) > 16]
AR[:, 5] = H(AR[:, 3], AR[:, 4])


def arrows(t):
    u = (t - AR[:, 6]) / AR[:, 7]
    m = (u >= 0) & (t < AR[:, 6] + AR[:, 7] + 14)
    a, u = AR[m], np.minimum(u[m], 1)
    d = a[:, 3:6] - a[:, :3]
    hgt = a[:, 9] * np.linalg.norm(d[:, :2], axis=1)
    p = a[:, :3] + d * u[:, None] + np.array((0, 0, 1.)) * (4 * hgt * u * (1 - u))[:, None]
    v = d + np.array((0, 0, 1.)) * (4 * hgt * (1 - 2 * u))[:, None]
    v /= np.linalg.norm(v, axis=1)[:, None]
    return p, v, a[:, 8] > .5, u


# ================================================================ parçacık havuzu (simülasyon saatiyle)
PT = []


def emit(p, v, t0, life, s0, s1, al, heat, kind, drag=2.2, buoy=0., wind=.5):
    n = len(p)
    f = lambda x: np.broadcast_to(np.asarray(x, float), n)
    PT.append(np.c_[p, v, f(t0), f(life), f(s0), f(s1), f(al), f(heat), f(kind), f(drag), f(buoy), f(wind), r3.random(n)])


def explosion(p, t, s=1.0, slow=1.0, snow=True):
    """Patlama: ateş topu + kıvılcım + kar/toprak sütunu + kara duman"""
    def dirs(n, up=.5):
        v = r3.normal(size=(n, 3))
        v[:, 2] = np.abs(v[:, 2]) * up + .15
        return v / np.linalg.norm(v, axis=1)[:, None]
    q = lambda n: np.repeat(np.asarray(p, float)[None], n, 0) + r3.normal(0, .35 * s, (n, 3))
    k = 1 / slow
    n = int(26 * s)
    emit(q(n), dirs(n, .9) * r3.uniform(3, 13, (n, 1)) * s * slow, t, r3.uniform(.35, .8, n) * k, .8 * s, 2.7 * s, 1., 1.5, 0, 3.0 * slow, 1.5)
    n = int(80 * s)
    emit(q(n), dirs(n, 1.1) * r3.uniform(8, 27, (n, 1)) * s ** .5 * slow, t, r3.uniform(.6, 1.9, n) * k, .015, .008, 1., r3.random(n), 2, .9 * slow, 0., .3)
    n = int(26 * s)
    emit(q(n), dirs(n, 1.4) * r3.uniform(3, 12, (n, 1)) * s * slow, t, r3.uniform(1.2, 2.8, n) * k, 1.0 * s, 3.6 * s, .40, 0, 1, 2.0 * slow, -.3)
    n = int(20 * s)
    emit(q(n), dirs(n, 1.0) * r3.uniform(1, 6, (n, 1)) * s * slow, t + r3.uniform(.05, .3, n), r3.uniform(2.5, 5.0, n) * k, 1.2 * s, 4.6 * s, .44, .10, 0, 1.6 * slow, 1.6)


for d_ in DEST:
    explosion(d_['imp'], d_['at'], 2.0, d_['slow'])
    p = d_['p']
    n = 70                              # çöken duvarın toz bulutu
    an = r3.uniform(0, TAU, n)
    emit(p + np.c_[np.cos(an) * 3, np.sin(an) * 3, r3.uniform(0, 7, n)], np.c_[np.cos(an) * r3.uniform(2, 9, n), np.sin(an) * r3.uniform(2, 9, n), r3.uniform(0, 2, n)],
         d_['at'] + r3.uniform(.15, 1.0, n), r3.uniform(2.5, 5, n), 1.5, 5.0, .26, 0, 1, 1.5, .1)
for t, p in IMPACT:
    explosion(p, t, .95)
# yanan yerlerin dumanı
for p, s, t0, t1 in fires:
    if t0 > 15 or s > 1.2:
        a, b = max(t0, 0), min(t1, 50)
        n = int((b - a) / (.22 if t0 > 15 else .5))
        if n > 0:
            emit(np.repeat(np.asarray(p)[None], n, 0) + r3.normal(0, .25 * s, (n, 3)) + (0, 0, 1.2 * s), r3.normal(0, .3, (n, 3)) + (0, 0, 1.5), np.linspace(a, b, n), r3.uniform(3, 5.5, n), .5 * s, 2.5 * s, .30 if t0 > 15 else .16, .05, 0, .5, .8, 1.)
            n *= 2
            emit(np.repeat(np.asarray(p)[None], n, 0) + r3.normal(0, .3 * s, (n, 3)) + (0, 0, .6 * s), r3.normal(0, .8, (n, 3)) + (0, 0, 3.0), r3.uniform(a, b, n), r3.uniform(.7, 2.2, n), .011, .006, .9, r3.random(n), 2, .5, 1.2, 1.2)
# koşan ve dövüşen askerlerin savurduğu kar/toz
fr_ = np.arange(int((Z.SAVAS - Z.T0) * 30), NFS, 11)
for f in fr_:
    v = (W['p'][min(f + 1, NFS - 1)] - W['p'][f]) * 30
    sp = np.hypot(*v.T)
    m = np.flatnonzero((sp > 3.0) & (r3.random(NU) < np.where(cavm[:NU], .95, .34) * np.where(np.arange(NU) < NMAIN, .7, 1.)))
    p = W['p'][f][m]
    cv = cavm[:NU][m]
    emit(np.c_[p, H(p[:, 0], p[:, 1]) + .2], np.c_[v[m] * .35, r3.uniform(.4, 1.5, len(m))], (f + F0) / 30 + r3.uniform(0, .3, len(m)), r3.uniform(.7, 1.5, len(m)), np.where(cv, .5, .28), np.where(cv, 1.7, .95), np.where(cv, .42, .30), 0, 1, 2.5, .1)
for t, x, y, kill in W['hits']:
    z = float(H(x, y)[0]) + 1.25
    n = 5 + 5 * int(kill)
    v = r3.normal(size=(n, 3)) * 3.2 + (0, 0, 1.5)
    emit(np.repeat(np.array((x, y, z))[None], n, 0), v, t, r3.uniform(.12, .4, n), .006, .003, 1., r3.random(n), 2, 1., -9., 0.)
PT = np.concatenate(PT)
PT = PT[np.argsort(PT[:, 6])]
print('parçacık', len(PT), round(time.time() - t_start), 'sn', flush=True)


def particles(t):
    i = np.searchsorted(PT[:, 6], t)
    q = PT[:i]
    a = t - q[:, 6]
    m = a < q[:, 7]
    q, a = q[m], a[m]
    d = q[:, 13]
    e = (1 - np.exp(-d * a)) / d
    p = q[:, :3] + q[:, 3:6] * e[:, None] + np.array((0, 0, 1.)) * (q[:, 14] * np.where(q[:, 12] == 2, .5 * a * a, a))[:, None] + WIND * (q[:, 15] * a)[:, None]
    v = q[:, 3:6] * np.exp(-d * a)[:, None] + np.array((0, 0, 1.)) * (q[:, 14] * np.where(q[:, 12] == 2, a, 1))[:, None] + WIND * q[:, 15:16]
    return q, p, v, a / q[:, 7], a


co = coll('efekt')
Q_smoke = DG.Quads('duman', DG.mat_puff('p_duman', (.018, .017, .018), (.085, .080, .082)), co, True)
Q_dust = DG.Quads('toz', DG.mat_puff('p_toz', (.36, .36, .38), (.66, .67, .71)), co)
Q_flame = DG.Quads('alev', DG.mat_flame(), co)
Q_spark = DG.Quads('kor', DG.mat_spark(), co)
Q_snow = DG.Quads('kar', DG.mat_flake(), co)
Q_arrow = DG.Quads('ok', DG.mat_arrow(), co, True)

# ================================================================ KAMERA
v3 = lambda *a: np.array(a, float)
lerp = lambda a, b, w: np.asarray(a, float) * (1 - w) + np.asarray(b, float) * w
gz = lambda p: float(H(p[0], p[1])[0])
s5 = lambda a, b, x: (lambda u: u * u * u * (u * (6 * u - 15) + 10))(min(max((x - a) / (b - a), 0.), 1.))


def _hot(t, r0, r1, sect):
    """Dövüşün en yoğun olduğu nokta"""
    h = W['hits'][(W['hits'][:, 0] > t - .6) & (W['hits'][:, 0] < t + 1.6)][:, 1:3]
    a = (np.arctan2(h[:, 1], h[:, 0]) - sect + math.pi) % TAU - math.pi
    r_ = np.hypot(*h.T)
    h = h[(np.abs(a) < .24) & (r_ > r0) & (r_ < r1)]
    if not len(h):
        return np.array((math.cos(sect), math.sin(sect))) * (r0 + r1) / 2
    return h[(np.hypot(h[:, None, 0] - h[None, :, 0], h[:, None, 1] - h[None, :, 1]) < 7).sum(1).argmax()]


DK = TH[1] + .5 * ((TH[0] - TH[1] + math.pi) % TAU - math.pi)            # mavi ile kırmızı arasındaki sınır
HOT = _hot(S(33.2), 52, 112, DK)
print('çarpışma merkezi r', np.hypot(*HOT).round(1), 'açı', round(math.degrees(math.atan2(HOT[1], HOT[0]))), flush=True)
for a_, b_, s_ in ((16, 6, 1.5), (-15, -9, 1.4), (4, 19, 1.5), (-6, -20, 1.6)):     # dönüşü aydınlatan enkaz ateşleri
    q_ = HOT + (a_, b_)
    fires.append([np.array((*q_, gz(q_) + .05)), s_, S(29.0), 1e9])
kom = lambda x, y, z: P3(0, -24 + x, 90 + y, z)
for x_, y_, s_ in ((-6.0, 1.5, .62), (5.2, 4.0, .58), (8.5, -2.0, .55), (-8, -5, .6)):         # komutanın çevresinde yanan enkaz
    fires.append([kom(x_, y_, .05), s_, TA + .6 + .3 * abs(x_), 1e9])
# ---- tek plan: (film sn, konum, bakış, objektif) → sık örneklenir, Gauss ile yumuşatılır
def yon(k, x, y, z, a, dz, uz=60):
    # Konum + yatay açıyla bakış (krallık yerelinde, derece)
    return P3(k, x, y, z), P3(k, x + uz * math.cos(math.radians(a)), y + uz * math.sin(math.radians(a)), z - dz)


def yuksel(t, fi, d, z):
    # Final: komutanın çevresinde ağır ağır dönen dikey yükseliş
    c_, s_ = math.cos(math.radians(fi)), math.sin(math.radians(fi))
    return t, kom(-2 - d * c_, 3 - d * s_, z), kom(-2, 3, 0), 20


KY = [
    (-1., P3(1, -16, 141.9, 1.55), P3(1, -22.5, 138.8, 1.95), 36), (0., P3(1, -17.2, 141.9, 1.55), P3(1, -24, 138.8, 1.95), 36),
    (5., P3(1, -29, 142.2, 1.6), P3(1, -36.5, 138.6, 2.2), 33), (8., P3(1, -42, 143.4, 1.8), P3(1, -54, 138.5, 3.2), 27),
    (11., P3(2, 30, 142.4, 3.2), P3(2, 18, 131, 2.8), 23), (12.6, P3(2, 18.5, 127, 9), P3(2, 14, 82, 12), 20), (14., P3(2, 14.9, 99, 20), P3(2, 14.5, 52, 18), 19),
    (15.2, *yon(2, 16, 69, 32, -42, 9), 19), (16.4, *yon(2, 33, 53, 44, 6, 22), 18), (17.6, *yon(2, 54, 64, 50, 55, 26), 17.5),
    (18.9, P3(2, 66, 92, 42), P3(1, 10, 190, 2), 17.5), (19.8, P3(1, -44, 106, 24), P3(1, 10, 108, 8), 18.5), (20.7, P3(1, -22, 102.2, 9.5), P3(1, 24, 101, 8), 19),
    (21.5, P3(1, 0, 102, 7.4), P3(1, 36, 93, 7), 20), (22.2, P3(1, 12, 101.5, 7.2), P3(1, 37, 91, 8.5), 20)]


def _ball(t):
    st = S(t)
    d = HERO['p1'] - HERO['p0']
    d[2] = 0
    L_ = np.linalg.norm(d)
    d /= L_
    sd = v3(-d[1], d[0], 0)
    if sd @ (kom(0, 60, 0) - kom(0, 0, 0)) < 0:
        sd = -sd                                    # meydan tarafından izle
    b = ball_at(HERO, st)
    w = (st - HERO['t0']) / (HERO['t1'] - HERO['t0'])
    back = ball_at(HERO, st - .30) * (1, 1, .72) + v3(0, 0, .28 * (BASE + 4))
    return back - d * lerp(6, 4, w) + sd * lerp(5.5, 9.5, w) + v3(0, 0, lerp(2.5, 1.0, w)), lerp(b, HERO['p1'], .02 + .12 * w) + v3(0, 0, -2.0), 20


for t in np.arange(23.0, 25.21, .1):
    KY.append((t, *_ball(t)))
KY += [(25.7, P3(0, -44, 98, 9.5), P3(0, -24, 72, 8.6), 21), (26.9, P3(0, -37, 100.5, 8.6), P3(0, -24, 72, 7.6), 21)]
g_ = v3(*HOT, gz(HOT))
v_ = g_ - P3(0, -24, 80, 0)          # dövüşün kaleye bakan değil, öbür yanı: kamera geri geri açılır, dönmez
a0 = math.atan2(v_[1], v_[0])
orb = lambda a, r, z: v3(g_[0] + math.cos(a) * r, g_[1] + math.sin(a) * r, gz((g_[0] + math.cos(a) * r, g_[1] + math.sin(a) * r)) + z)
KY.append((28.2, lerp(P3(0, -35, 103, 13), orb(a0, 16, 14), .42), lerp(P3(0, -24, 74, 5), g_ + v3(0, 0, 1), .35), 20.5))
for t in np.arange(29.6, 34.91, .1):
    u = (t - 29.6) / 5.3
    KY.append((t, orb(a0 + TAU * (u * .9 + .1 * s5(0, 1, u)), 15.5 - 2.5 * math.sin(math.pi * u), 7.4 - 2.0 * math.sin(math.pi * u)), g_ + v3(0, 0, 1.3), 21))
KY += [(36.0, lerp(orb(a0, 15, 9), kom(13, 15, 7), .55), lerp(g_, kom(0, 0, 2), .75), 21.5), (37.1, kom(12.5, 13, 6.6), kom(0, 0, 2.3), 23), (38.0, kom(10.5, 3.5, 4.6), kom(0, 0, 2.5), 25), (38.8, kom(7.0, -2.4, 3.5), kom(-.2, .4, 2.6), 26.5),
       (39.8, kom(3.6, -5.2, 2.9), kom(-.8, 1.5, 2.75), 26), (41.4, kom(2.0, -5.1, 2.7), kom(-.9, 2.5, 2.8), 26), (42.7, kom(1.1, -4.5, 2.6), kom(-.8, 3.0, 2.85), 26),
       (43.6, kom(2.2, -4.4, 3.0), kom(-4.2, 2.6, 3.2), 25.5), (44.6, kom(5.0, -3.8, 4.3), kom(-13, -.5, 5.2), 24), (45.8, kom(9.5, -1.5, 7.2), kom(-27, -6, 7.2), 22.5), (47.0, kom(15, 3, 11.5), kom(-30, -5, 5.5), 22),
       (48.2, kom(18, 11, 15), kom(-18, -1, 1.5), 21.5), yuksel(49.8, 205, 29, 22), yuksel(51.2, 194, 29, 28), yuksel(52.6, 183, 33, 38), yuksel(54., 172, 38, 49), yuksel(55.4, 162, 43, 60)]
KY.sort(key=lambda k: k[0])
kt = np.array([k[0] for k in KY])
kv = np.array([np.r_[k[1], k[2], k[3]] for k in KY])
dt_ = 1 / 120
tt_ = np.arange(-.9, 55.2, dt_)


def _pchip(x, y, q):
    """Aşmayan, yumuşak ara değer (Fritsch–Carlson)"""
    hh = np.diff(x)[:, None]
    dl = np.diff(y, axis=0) / hh
    m = np.zeros_like(y)
    w1, w2 = 2 * hh[1:] + hh[:-1], hh[1:] + 2 * hh[:-1]
    with np.errstate(all='ignore'):
        hm = (w1 + w2) / (w1 / dl[:-1] + w2 / dl[1:])
    cat = (dl[:-1] * hh[1:] + dl[1:] * hh[:-1]) / (hh[1:] + hh[:-1])            # eğri yolda düz çizgi oluşmasın
    m[1:-1] = np.where(dl[:-1] * dl[1:] > 0, hm, cat * .35)
    m[1:-1] = .5 * m[1:-1] + .5 * cat
    m[0], m[-1] = dl[0], dl[-1]
    i = np.clip(np.searchsorted(x, q) - 1, 0, len(x) - 2)
    h_ = hh[i]
    u = ((q - x[i]) / h_[:, 0])[:, None]
    return (2 * u ** 3 - 3 * u ** 2 + 1) * y[i] + (u ** 3 - 2 * u ** 2 + u) * h_ * m[i] + (-2 * u ** 3 + 3 * u ** 2) * y[i + 1] + (u ** 3 - u ** 2) * h_ * m[i + 1]


def _gs(a, sg):
    n = int(4 * sg / dt_)
    k = np.exp(-.5 * (np.arange(-n, n + 1) * dt_ / sg) ** 2)
    k /= k.sum()
    p = np.pad(a, ((n, n), (0, 0)), 'edge')
    return np.stack([np.convolve(p[:, i], k, 'valid') for i in range(a.shape[1])], 1)


CP = _gs(_pchip(kt, kv, tt_), .26)
d_ = CP[:, 3:6] - CP[:, :3]
n_ = np.linalg.norm(d_, axis=1)
ya_ = np.unwrap(np.arctan2(d_[:, 1], d_[:, 0]))
pi_ = np.arcsin(d_[:, 2] / n_)
ys_ = _gs(np.stack([ya_, pi_], 1), .55)
w_ = np.clip(np.minimum((tt_ - 13.6) / 1.2, (21.0 - tt_) / .9), 0, 1) + np.clip(np.minimum((tt_ - 42.6) / .8, (46.8 - tt_) / .8), 0, 1) * .8
w_ = (w_ * w_ * (3 - 2 * w_))
ya_, pi_ = ya_ + (ys_[:, 0] - ya_) * w_, pi_ + (ys_[:, 1] - pi_) * w_
CP[:, 3:6] = CP[:, :3] + n_[:, None] * np.stack([np.cos(pi_) * np.cos(ya_), np.cos(pi_) * np.sin(ya_), np.sin(pi_)], 1)
vel_ = np.gradient(CP[:, :3], dt_, axis=0)
acc_ = np.gradient(vel_, dt_, axis=0)
fw_ = CP[:, 3:6] - CP[:, :3]
rt_ = np.stack([fw_[:, 1], -fw_[:, 0], 0 * fw_[:, 0]], 1)
rt_ /= np.linalg.norm(rt_, axis=1)[:, None] + 1e-6
BANK = _gs(np.clip(-(acc_ * rt_).sum(1) / 9.8 * .40, -.22, .22)[:, None], .40)[:, 0] * np.interp(tt_, [10, 12, 20, 21.5, 49, 50.5], [0, .45, .45, 1, 1, 0])
SH = [(TA, .55), (TB, .22), (Z.SAVAS, .35), (S(Z.INTIKAM), .4)]


def camera(t):
    x = np.clip((t - tt_[0]) / dt_, 0, len(tt_) - 1.001)
    i = int(x)
    c = CP[i] * (1 - (x - i)) + CP[i + 1] * (x - i)
    p, l, lens = c[:3].copy(), c[3:6], c[6]
    if t < 54:
        p[2] = max(p[2], max(gz(p), 0) + 1.2)
    bank = float(np.interp(t, tt_, BANK))
    p, l = Vector(p), Vector(l)
    q = (l - p).to_track_quat('-Z', 'Y')
    hold = .6 if t < 11 else 1.                          # elde taşınan kameranın nefesi
    p += Vector((math.sin(t * .9), math.cos(t * .7 + 1), .7 * math.sin(t * 1.1 + 2))) * .022 * hold
    yaw, pit, roll = .0022 * hold * math.sin(t * 1.3), .0020 * hold * math.sin(t * 1.7 + 1), bank + .003 * math.sin(t * .8)
    st = S(t)
    for t0, am in SH:
        d = st - t0
        if 0 <= d < 1.2:
            g = am * (1 - d / 1.2) ** 2 * math.radians(1.5)
            pit += g * math.sin(d * 38)
            roll += g * .8 * math.sin(d * 31 + 1)
            yaw += g * .5 * math.sin(d * 43 + 2)
    rum = math.radians(.10) * s5(43.2, 44.6, t) * (1 - s5(47, 50, t))       # yaklaşan atlıların yer sarsıntısı
    pit += rum * math.sin(t * 31)
    yaw += rum * .7 * math.sin(t * 27 + 1)
    q = q @ Quaternion((0, 1, 0), yaw) @ Quaternion((1, 0, 0), pit) @ Quaternion((0, 0, 1), roll)
    return p, q, lens, max((l - p).length, 2.)


if 'yol' in OPT:                                        # kamera yolunun binalara uzaklığı ve hızı
    bpy.context.view_layer.update()
    dg_ = bpy.context.evaluated_depsgraph_get()
    dirs_ = [Vector((math.cos(a) * math.cos(e), math.sin(a) * math.cos(e), math.sin(e))) for e in (-1.2, -.5, 0, .5, 1.2) for a in np.arange(0, TAU, TAU / 12)]
    for t in np.arange(0, 54.01, .2):
        p = camera(t)[0]
        v = np.linalg.norm(np.interp(t, tt_, np.arange(len(tt_))) * 0 + vel_[int((t - tt_[0]) / dt_)])
        best = (99, '')
        for d in dirs_:
            ok, hp, _, _, ob, _ = sc.ray_cast(dg_, p, d, distance=8)
            if ok and (hp - p).length < best[0]:
                best = ((hp - p).length, ob.name)
        q0, q1 = camera(t)[1], camera(t + 1 / 30)[1]
        om_ = math.degrees((q0.conjugated() @ q1).angle) * 30
        om_ = min(om_, abs(360 * 30 - om_))
        print(f'YOL {t:5.1f} dönüş {om_:5.1f} hız {v:5.1f} z {p.z:6.1f} en yakın {best[0]:5.1f} {best[1]}')
    if OPT['yol'] == '2':
        sys.exit()


cam = bpy.data.objects.new('Kamera', bpy.data.cameras.new('Kamera'))
cam.rotation_mode = 'QUATERNION'
cam.data.clip_start, cam.data.clip_end = .25, 9000
sc.collection.objects.link(cam)
sc.camera = cam

# ---- çim: yalnız alçak çekimlerin geçtiği yerlerde
gm_ = DG.mat_leaf('d_cim', (.085, .115, .030), (.240, .210, .075), snow=.9)
gts = [DG.grass_tile(i, gm_) for i in range(4)]
cells = set()
for f in range(0, Z.FRAMES, 4):
    t = f / 30
    p, q, ln, ds = camera(t)
    if p.z - max(gz(p), 0) < 13:
        fw = q @ Vector((0, 0, -1))
        for d in range(2, 34, 3):
            for s in range(-int(d * .7) - 3, int(d * .7) + 4, 3):
                x, y = p.x + fw.x * d - fw.y * s, p.y + fw.y * d + fw.x * s
                cells.add((round(x / 2.6), round(y / 2.6)))
ng = 0
GR = []
for i, j in cells:
    x, y = i * 2.6 + rng.uniform(-.5, .5), j * 2.6 + rng.uniform(-.5, .5)
    if abs(x) > EXT - 2 or abs(y) > EXT - 2:
        continue
    a, b = int((x + EXT) / STEP), int((y + EXT) / STEP)
    if W['road'][a, b] > .35 or rng.random() < W['trod'][a, b] * .8 or W['sd'][a, b] < 8:
        continue
    if any(math.hypot(x - bb[3][0], y - bb[3][1]) < (46 if bb[0] == 'kale' else 4) for bb in bobj if abs(bb[3][0] - x) < 50 and abs(bb[3][1] - y) < 50):
        continue
    GR.append(obj(gts[rng.integers(4)], 'doga', (x, y, gz((x, y))), rng.uniform(0, 6.28), rng.uniform(.8, 1.25)))
    ng += 1
print('çim karosu', ng, round(time.time() - t_start), 'sn', flush=True)

# ================================================================ ışık havuzu
NST, NDY = 110, 12
lamps = []
for i in range(NST + NDY):
    l = bpy.data.lights.new('ates', 'POINT')
    l.color, l.shadow_soft_size, l.energy = (1., .40, .11), .25, 0.
    o = bpy.data.objects.new('ates', l)
    coll('isik').objects.link(o)
    lamps.append((l, o))
FP = np.array([f[0] for f in fires])
FS = np.array([f[1] for f in fires])
FT = np.array([(f[2], f[3]) for f in fires])
FR = rng.random(len(fires))
GRD = np.arange(-.5, 55.6, .5)
MEM = []
for t in GRD:
    t = min(max(t, 0), 54)
    p, q, _, ds = camera(t)
    fw = np.array(q @ Vector((0, 0, -1)))
    c = np.array(p) + fw * min(ds, 30) * .7
    d = np.linalg.norm(FP - c, axis=1)
    on = (FT[:, 0] <= S(t + .6)) & (FT[:, 1] > S(t))
    sc_ = on * FS ** 2.2 / (d ** 2 + 60)
    pt = sim(S(t))[0][torchers]
    st_ = .45 / (np.hypot(*(pt - c[:2]).T) ** 2 + 60 + (c[2] - BASE) ** 2)
    al = np.r_[sc_, st_]
    m_ = np.zeros(len(al))
    o = np.argsort(-al)[:62]
    m_[o[al[o] > 0]] = 1
    MEM.append(m_)
MEM = np.array(MEM)


def pick(t):
    """(ateş no, ağırlık): komşu zaman dilimlerinin seçimi arasında yumuşak geçiş, ışık zıplamaz"""
    x = (t - GRD[0]) / .5
    i = int(x)
    u = x - i
    u = u * u * (3 - 2 * u)
    w = MEM[i] * (1 - u) + MEM[min(i + 1, len(MEM) - 1)] * u
    o = np.flatnonzero(w > 0)
    return o[np.argsort(-w[o])][:NST], w


# ================================================================ kompozisyon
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
for k, v in (('Type', 'Bloom'), ('Quality', 'High'), ('Threshold', 1.4), ('Strength', .38), ('Size', .62), ('Saturation', 1.0)):
    try:
        gl.inputs[k].default_value = v
    except Exception as e:
        print('glare', k, e)
tree.links.new(mx.outputs[2], gl.inputs['Image'])
tree.links.new(gl.outputs['Image'], go.inputs[0])

# ================================================================ render ayarı
r = sc.render
r.engine = 'CYCLES'
pr = bpy.context.preferences.addons['cycles'].preferences
pr.compute_device_type = 'OPTIX'
pr.get_devices()
for d in pr.devices:
    d.use = d.type == 'OPTIX'
c = sc.cycles
c.device = 'GPU'
c.samples, c.adaptive_threshold, c.adaptive_min_samples = int(OPT.get('samples', 48)), .03, 8
c.use_animated_seed = True
c.max_bounces, c.diffuse_bounces, c.glossy_bounces, c.transmission_bounces, c.transparent_max_bounces = 4, 2, 2, 1, 160
c.use_denoising, c.denoiser = True, 'OPTIX' if OPT.get('dn') == 'optix' else 'OPENIMAGEDENOISE'
try:
    c.denoising_use_gpu = True
except Exception:
    pass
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
cam.data.dof.aperture_fstop = 4.0

# ================================================================ kare kurulumu
mov = np.flatnonzero(moving)
ustate = [None] * (NU + NP)
hero_pool = {}
hero_used = []


def subframe(t):
    """Hareket bulanıklığı için her alt karede: konumlar (ağ değişmez)"""
    st = S(t)
    if st * 30 > F0 - 1:
        p, y, _, _ = sim(st)
        z = H(p[:, 0], p[:, 1])
        for i in mov:
            o = units[i]
            o.location = (p[i, 0], p[i, 1], z[i])
            o.rotation_euler.z = y[i]
    pc, q, lens, ds = camera(t)
    cam.location, cam.rotation_quaternion, cam.data.lens = pc, q, lens
    cam.data.dof.focus_distance = ds
    for b, o in zip(BALLS, bobs):
        on = b['t0'] <= st < b['t1']
        if on:
            o.location = ball_at(b, st)
            o.rotation_euler = (st * 5, st * 3, 0)
    for c_ in cats:
        c_['ob'].rotation_quaternion = Quaternion((0, 0, 1), c_['a']) @ Quaternion((1, 0, 0), arm_angle(c_, st))
    for ob, c0, v, ax_, spin, dl, tl, at, slow, q0 in CH:
        s = (st - at) * slow - dl
        if s < -.1 or s > tl + 1.0:
            if s > 0 and ob.get('son'):
                continue
            s = min(max(s, 0), tl + 1.0)
            if st > at:
                ob['son'] = 1
        s = max(s, 0)
        a = min(s, tl)
        p = c0 + v * a - v3(0, 0, 4.9 * a * a)
        an = spin * a
        if s > tl:
            e = min((s - tl) / .8, 1)
            k = 1 - (1 - e) ** 2
            p = p + v3(v[0], v[1], 0) * .16 * k + v3(0, 0, .35 * math.sin(math.pi * min(e * 1.6, 1)))
            an += spin * .25 * k
        ob.location, ob.rotation_quaternion = p, Quaternion(ax_, an) @ q0
    for i, o in enumerate(ships):
        o.rotation_euler.x, o.rotation_euler.y = .03 * math.sin(t * .9 + i), .045 * math.sin(t * .7 + i * 2)
        o.location.z = .1 + .18 * math.sin(t * .8 + i)


def handler(scene, dg=None):
    subframe(scene.frame_current_final / Z.FPS)


def setup(fr):
    t = fr / Z.FPS
    st = S(t)
    k = sky.set(t, air)
    amb = Z.AMB(t)
    air['Saat'].default_value = amb
    kv.outputs[0].default_value, sv.outputs[0].default_value = float(k['k']), float(k['sky'])
    FOGC.default_value = (*(k['fog'] * float(k['world']) * 1.25), 1)
    pc, q, lens, ds = camera(t)
    C = np.array(pc)
    R, U, F_ = (np.array(q @ Vector(v)) for v in ((1, 0, 0), (0, 1, 0), (0, 0, -1)))
    # ---- birlikler: uzaktakiler ortak duruş ağları, kameraya yakınlar kareye özel deri giydirme
    p, y, cl, ph = sim(st)
    pz = np.c_[p, H(p[:, 0], p[:, 1])]
    allp = np.r_[pz, ppos]
    if cl is None:
        cl, ph = np.where(cavm[:NU], CI['hidle'], CI['idle']), (PHG[:NU] + amb / 3.6) % 1
        for kk, (a, b) in CHEER.items():
            if a <= t < b:
                m = (uking[:NU] == kk) & ~cavm[:NU] & ~archm[:NU]
                cl = np.where(m, CI['cheer'], cl)
                ph = np.where(m, (t / (2 * BEAT)) % 1, ph)
    gcl, gph = np.full(NP, CI['idle']), (PHG[NU:] + amb / 3.4) % 1
    if st > Z.SAVAS - 1:
        gcl[:] = CI['shoot']
        gph = ((st - Z.SAVAS) / (BAR / 2) + .5 + (PHG[NU:] - .5) * .08) % 1
    cl, ph = np.r_[cl, gcl], np.r_[ph, gph]
    dist = np.linalg.norm(allp + (0, 0, 1) - C, axis=1)
    vis = ((allp - C) @ F_ > -2)
    near = np.flatnonzero((dist < 24) & vis)
    near = near[np.argsort(dist[near])][:56]
    for i, key in hero_used:
        ustate[i] = None
    hero_used.clear()
    hs = set(near.tolist())
    cnt = {}
    hide = dist < np.where(cavm, 2.1, 1.05)
    hide[DST] |= t < 43.0
    hide[STG] |= t < 31.2
    for i in range(NU + NP):
        c_, kd = int(cl[i]), int(ukind[i])
        o = units[i]
        if i in hs:
            j = cnt[kd] = cnt.get(kd, -1) + 1
            b = BODY[KINDS[kd]]
            V = A.skin(b, A.CLIPS[CLIP[c_]](float(ph[i]), KINDS[kd].replace('h_', '')))
            if (kd, j) not in hero_pool:
                hero_pool[kd, j] = ML.to_mesh(f'h{kd}_{j}', V, b['F'], b['M'], m_as, b['V'], b['UV'])
            me = hero_pool[kd, j]
            me.vertices.foreach_set('co', V.astype(np.float32).ravel())
            me.update()
            o.data = me
            hero_used.append((i, j))
            ustate[i] = ('h', c_)
            if i in bobjs:
                bone_flag(i, A.hand(A.CLIPS[CLIP[c_]](float(ph[i]), KINDS[kd].replace('h_', ''))), y, t)
        else:
            nb = BIN[CLIP[c_]]
            b = int(ph[i] * nb) % nb if CLIP[c_] in A.LOOPS else min(int(round(ph[i] * (nb - 1))), nb - 1)
            if ustate[i] != (c_, b):
                o.data = cmesh(kd, c_, b)
                ustate[i] = (c_, b)
            if i in bobjs:
                bone_flag(i, chand(kd, c_, b), y, t)
        if o.hide_render != bool(hide[i]):
            o.hide_render = bool(hide[i])
            if i in bobjs:
                bobjs[i][0].hide_render = bool(hide[i])
    WSP[0] = 1.75 * amb
    for o, r0 in fobj:
        o.data = FM[int((WSP[0] + r0) * FN) % FN]
    for i, (o, r0) in bobjs.items():
        o.data = FM[int((WSP[0] * 1.15 + r0) * FN) % FN]
    for d_ in DEST:
        on = st >= d_['at']
        for o in d_['whole']:
            o.hide_render = on
        for o in d_['still']:
            o.hide_render = not on
    for b, o in zip(BALLS, bobs):
        o.hide_render = not b['t0'] <= st < b['t1']
    # çim: karla gömülür, kamera yükseldikçe erir
    g_ = (1 - .55 * float(k['kar'])) * (1 - ss(5, 15, C[2] - max(gz(C), 0)))
    for o in GR:
        if abs(o.scale.z - g_) > .002:
            o.scale.z = max(g_, .001)
        if o.hide_render != bool(g_ < .02):
            o.hide_render = bool(g_ < .02)
    P_ = kom_poz(t)
    V = A.skin(KB, P_)
    kom_me.vertices.foreach_set('co', V.astype(np.float32).ravel())
    kom_me.update()
    Rh, Th = A.hand(P_)
    z_ = Rh[:, 1]
    a_ = WA - KOMA
    d_ = (math.atan2(R[1], R[0]) - WA + math.pi / 2) % math.pi - math.pi / 2       # finalde rüzgâr döner: sancak kameraya yüzünü verir
    a_ += d_ * .92 * float(ss(47.5, 51., t))
    x_ = np.array((math.cos(a_), math.sin(a_), 0.))
    x_ = x_ - z_ * (x_ @ z_)
    x_ /= np.linalg.norm(x_)
    fs_ = 1.25 + 1.15 * float(ss(48.5, 52., t))          # kamera uzaklaşırken sancak seçilir kalsın
    M_ = np.eye(4)
    M_[:3, 0], M_[:3, 1], M_[:3, 2], M_[:3, 3] = x_ * fs_, np.cross(z_, x_) * fs_, z_ * fs_, Th + z_ * 2.66
    kom_f.data = KF[int(WSP[0] * FN) % FN]
    kom_f.matrix_local = Matrix(M_.tolist())
    moloz.hide_render = kom_o.hide_render = kom_f.hide_render = t < 31.2
    fx(t, st, k, C, R, U, F_, pz, y, cl, ph)


WSP = [None, 0]


def bone_flag(i, hd, y, t):
    o = bobjs[i][0]
    Rh, Th = hd
    z = Rh[:, 1]
    a = WA - float(y[i])
    x = np.array((math.cos(a), math.sin(a), 0.))
    x = x - z * (x @ z)
    x /= np.linalg.norm(x)
    org = Th + z * 2.66
    M = np.eye(4)
    M[:3, 0], M[:3, 1], M[:3, 2], M[:3, 3] = x, np.cross(z, x), z, org
    o.matrix_local = Matrix(M.tolist())


SNOW = np.random.default_rng(99).random((9000, 5))


def fx(t, st, k, C, R, U, F_, pz, y, cl, ph):
    gece = float(k['gece'])
    Zup = np.array((0, 0, 1.))
    # ---- parçacıklar
    q, p, v, u, age = particles(st)
    d = np.linalg.norm(p - C, axis=1)
    fr_ok = ((p - C) @ F_ > -1) & (d < 480)
    for kd, Q in ((0, Q_smoke), (1, Q_dust)):
        m = (q[:, 12] == kd) & fr_ok
        if m.sum() > 2600:                      # en görünür olanlar
            idx = np.flatnonzero(m)
            m = np.zeros_like(m)
            m[idx[np.argsort(d[idx] / (q[idx, 9] + .1))[:2600]]] = True
        qq, uu = q[m], u[m]
        s = qq[:, 8] + (qq[:, 9] - qq[:, 8]) * uu ** .5
        al = qq[:, 10] * np.minimum(1, uu * 9) * (1 - uu) ** 1.3 * np.clip((d[m] - .8 * s - .4) / 2.5, 0, 1)
        an = qq[:, 16] * 6.28 + (qq[:, 16] - .5) * age[m] * .5
        X, Y_ = R * np.cos(an)[:, None] + U * np.sin(an)[:, None], -R * np.sin(an)[:, None] + U * np.cos(an)[:, None]
        Q.write(p[m], X * s[:, None], Y_ * s[:, None], qq[:, 16], np.c_[al, qq[:, 11] * np.clip(1 - uu * 1.25, 0, 1) ** 1.5 if kd == 0 else 0 * al, age[m]])
    # ---- kıvılcım: hızı boyunca uzayan çizgi
    m = (q[:, 12] == 2) & fr_ok & (d < 230) & (d > 2.2)
    qq, uu, vv, pp = q[m], u[m], v[m], p[m]
    wdt = np.maximum(np.minimum(qq[:, 8] * (1 - .6 * uu), d[m] * .0011), d[m] * .00036)
    tow = C - pp
    side = np.cross(vv, tow)
    side /= np.linalg.norm(side, axis=1)[:, None] + 1e-6
    sp, ax_, ay_ = pp, side * wdt[:, None], vv * .017 + vv / (np.linalg.norm(vv, axis=1)[:, None] + 1e-6) * wdt[:, None]
    kk = np.c_[(1 - uu) ** .7 * np.minimum(1, 1.2 * (.0 + wdt * 0 + 1)), qq[:, 11], 0 * uu]
    # yanan güllelerin izi
    FPp, FSz, FPw, FRn = [], [], [], []
    tr_p, tr_s, tr_a, tr_h, tr_r = [], [], [], [], []
    ev = []
    for i, b in enumerate(BALLS):
        if b['t0'] <= st < b['t1'] + 1.2:
            n = 96 if b['hero'] else 90
            rt = 120. if b['hero'] else 110.
            tt = np.floor(st * rt) / rt - np.arange(n) / rt
            lag = st - tt
            on = (tt >= b['t0']) & (tt < b['t1'])
            if on.any():
                L, tt = lag[on], tt[on]
                pb = ball_at(b, tt)
                rn = (np.round(tt * rt) * .61803 + i * .37) % 1
                w = L / L.max() if L.max() > 0 else L
                tr_p.append(pb + Zup * (L[:, None] * 1.2) + WIND * L[:, None])
                tr_s.append((.65 + 2.3 * w) * (1.15 if b['hero'] else .9))
                tr_a.append((1 - w) ** 1.4 * (.6 if b['hero'] else .85))
                tr_h.append(np.clip(1 - w * 1.9, 0, 1) * 1.7)
                tr_r.append(rn)
            if st < b['t1']:
                pb = ball_at(b, st)
                ev.append((pb, 5000. if b['hero'] else 4500.))
                vel = ball_at(b, st + .02) - ball_at(b, st - .02)
                FPp.append(pb)
                FSz.append(1.15)
                FRn.append((i * .37) % 1)
                FPw.append(-vel / np.linalg.norm(vel))
    if tr_p:
        P_, s, al, h_, rn = map(np.concatenate, (tr_p, tr_s, tr_a, tr_h, tr_r))
        al = al * np.clip((np.linalg.norm(P_ - C, axis=1) - s * .7) / 3, 0, 1)
        an = rn * 6.28
        X, Y_ = R * np.cos(an)[:, None] + U * np.sin(an)[:, None], -R * np.sin(an)[:, None] + U * np.cos(an)[:, None]
        # duman katmanına ekle
        old = Q_smoke.ob.data
        n0 = len(old.vertices) // 4
        if n0:
            co_ = np.empty(n0 * 12, np.float32)
            old.vertices.foreach_get('co', co_)
            co_ = co_.reshape(n0, 4, 3)
            kq, kk_ = np.empty(n0 * 12, np.float32), np.empty(n0 * 12, np.float32)
            old.attributes['q'].data.foreach_get('vector', kq)
            old.attributes['k'].data.foreach_get('vector', kk_)
            Pm = co_.mean(1)
            X0, Y0 = (co_[:, 1] - co_[:, 0]) / 2, (co_[:, 3] - co_[:, 0]) / 2
            Q_smoke.write(np.r_[Pm, P_], np.r_[X0, X * s[:, None]], np.r_[Y0, Y_ * s[:, None]], np.r_[kq.reshape(n0, 4, 3)[:, 0, 2], rn], np.r_[kk_.reshape(n0, 4, 3)[:, 0], np.c_[al, h_, 0 * al]])
        else:
            Q_smoke.write(P_, X * s[:, None], Y_ * s[:, None], rn, np.c_[al, h_, 0 * al])
    # ---- alevler: mangal, meşale, yangın, meşaleciler
    on = (FT[:, 0] <= st) & (FT[:, 1] > st)
    df = np.linalg.norm(FP - C, axis=1)
    m = np.flatnonzero(on & (df < 620) & ((FP - C) @ F_ > -3))
    gr = np.clip((st - FT[m, 0]) / 1.6, 0, 1) ** .7
    base, sz, rn = [FP[m]], [FS[m] * gr], [FR[m]]
    tp = []
    if len(torchers):
        for i in torchers:
            o_, kd = units[i], int(ukind[i])
            c_ = int(cl[i])
            if CLIP[c_] in ('death', 'death2') or (int(i) in RELS and t < Z.INTIKAM + .25 * (i % 7) / 7) or (i >= NMAIN and t < 31.2):
                continue
            nb = BIN[CLIP[c_]]
            b_ = int(ph[i] * nb) % nb if CLIP[c_] in A.LOOPS else min(int(round(ph[i] * (nb - 1))), nb - 1)
            Rh, Th = chand(kd, c_, b_)
            l = Th + Rh @ np.array((0, .52, 0))
            a = float(y[i])
            tp.append((i, pz[i] + np.array((math.cos(a) * l[0] - math.sin(a) * l[1], math.sin(a) * l[0] + math.cos(a) * l[1], l[2]))))
        if tp:
            base.append(np.array([x[1] for x in tp]))
            sz.append(np.full(len(tp), .42))
            rn.append(np.array([(x[0] * .618) % 1 for x in tp]))
    base, sz, rn = np.concatenate(base), np.concatenate(sz), np.concatenate(rn)
    Pf, Xf, Yf, Rf, Kf = [], [], [], [], []
    dz = np.linalg.norm(base - C, axis=1)
    vw = np.maximum(sz, dz * .0016)               # çok uzakta da parlak nokta kalsın
    for j, (ox, w, h, pw) in enumerate(((0., .62, 1.15, 1.), (.26, .42, .80, .8), (-.28, .40, .72, .8))):
        mm = np.ones(len(base), bool) if j == 0 else (sz > .7) & (dz < 160)
        a = rn[mm] * 6.28 + j
        pc = base[mm] + R * (ox * sz[mm])[:, None] + Zup * (vw[mm] * h * .86)[:, None]
        Pf.append(pc)
        Xf.append(R * (vw[mm] * w)[:, None])
        Yf.append(Zup * (vw[mm] * h)[:, None] + WIND * (vw[mm] * h * .22)[:, None])
        Rf.append((rn[mm] + j * .31) % 1)
        Kf.append(np.c_[np.ones(mm.sum()), pw * np.full(mm.sum(), .55 + .45 * gece), Z.AMB(t) + rn[mm] * 20])
    if FPp:
        n = len(FPp)
        ax3 = np.array(FPw)
        sd = np.cross(ax3, F_)
        sd /= np.linalg.norm(sd, axis=1)[:, None] + 1e-6
        Pf.append(np.array(FPp) + ax3 * 1.5)
        Xf.append(sd * 1.15)
        Yf.append(ax3 * 2.2)
        Rf.append(np.array(FRn))
        Kf.append(np.c_[np.ones(n), np.full(n, 1.5), np.full(n, t * 1.6)])
    # ---- oklar
    pa, va, fa, ua = arrows(st)
    da = np.linalg.norm(pa - C, axis=1)
    m = (da < 260) & ((pa - C) @ F_ > 0)
    pa, va, fa, ua, da = pa[m], va[m], fa[m], ua[m], da[m]
    if len(pa):
        s1 = np.cross(va, C - pa)
        s1 /= np.linalg.norm(s1, axis=1)[:, None] + 1e-6
        w = np.maximum(.011, da * .00035)
        wp = s1 * (w * 3.2)[:, None]
        tail = pa - va * .40
        Q_arrow.write(np.r_[pa, tail], np.r_[s1 * w[:, None], wp], np.r_[va * .52, va * .10], np.zeros(len(pa) * 2), np.zeros((len(pa) * 2, 3)))
        m = fa & (ua < 1)
        if m.any():
            tipp = pa[m] + va[m] * .5
            n = m.sum()
            sz_ = np.maximum(.16, da[m] * .0022)
            Pf.append(tipp - va[m] * (sz_ * .9)[:, None])
            Xf.append(s1[m] * (sz_ * .7)[:, None])
            Yf.append(-va[m] * (sz_ * 1.7)[:, None])
            Rf.append(np.arange(n) * .618 % 1)
            Kf.append(np.c_[np.ones(n), np.full(n, .9), t * 2 + np.arange(n) * .3])
    else:
        Q_arrow.write(np.zeros((0, 3)), 0, 0, np.zeros(0), np.zeros((0, 3)))
    Q_flame.write(*map(np.concatenate, (Pf, Xf, Yf, Rf, Kf)))
    Q_spark.write(sp, ax_, ay_, np.zeros(len(sp)), kk)
    # ---- kar: kameranın çevresindeki kutuda sarılan taneler, rüzgârla çizgileşir
    yag = float(k['yag'])
    n = int(9000 * min(1, yag * 1.05))
    if n > 20:
        B = np.array((17., 17., 12.))
        s = SNOW[:n]
        wind = WIND * (2.5 + 9.5 * yag) + np.array((0, 0, -1.9 - 1.6 * yag))
        vel = wind * (.75 + .5 * s[:, 3:4])
        ta = Z.AMB(t)
        vel = (WIND * 5.5 + np.array((0, 0, -2.6))) * (.75 + .5 * s[:, 3:4])
        pw = s[:, :3] * 2 * B + vel * ta + np.stack([np.sin(ta * 2.1 + s[:, 3] * 40), np.cos(ta * 1.7 + s[:, 4] * 40), np.sin(ta * 1.3 + s[:, 4] * 30) * .4], -1) * .30
        ctr = C + F_ * 11
        pw = ctr + (pw - ctr + B) % (2 * B) - B
        c0, c1 = camera(t - .012)[0], camera(t + .012)[0]
        vc = np.array(c1 - c0) / .024
        rv = vel * (Z.AMB(t + .02) - Z.AMB(t - .02)) / .04 - vc
        dd = np.linalg.norm(pw - C, axis=1)
        ok = dd > 1.1
        pw, rv, s, dd = pw[ok], rv[ok], s[ok], dd[ok]
        r0 = (.011 + .016 * s[:, 4]) * (1 + dd * .03)
        st_ = rv * (.5 / 30 * .5)
        Ln = np.linalg.norm(st_, axis=1)
        dr = st_ / (Ln[:, None] + 1e-6)
        sd = np.cross(dr, C - pw)
        sd /= np.linalg.norm(sd, axis=1)[:, None] + 1e-6
        Q_snow.write(pw, sd * r0[:, None], dr * (r0 + Ln)[:, None], s[:, 3], np.c_[np.clip(r0 / (r0 + Ln * .55), .22, 1) * .9, s[:, :2]])
    else:
        Q_snow.write(np.zeros((0, 3)), 0, 0, np.zeros(0), np.zeros((0, 3)))
    # ---- lambalar
    idx, wgt = pick(t)
    tpd = {i: p for i, p in tp}
    nf = len(FP)
    for j in range(NST):
        l, o = lamps[j]
        e = 0.
        if j < len(idx):
            i = int(idx[j])
            fk = 1 + .18 * math.sin(t * 13 + i * 2.1) + .12 * math.sin(t * 23.7 + i * 1.3)
            if i < nf:
                if FT[i, 0] <= st < FT[i, 1]:
                    g_ = min(1, (st - FT[i, 0]) / 1.2)
                    e, o.location = 1900 * FS[i] ** 2.1 * g_, FP[i] + (0, 0, .75 * FS[i])
                    l.shadow_soft_size = .22 * FS[i]
            else:
                i = int(torchers[i - nf])
                if i in tpd:
                    e, o.location, l.shadow_soft_size = (420. if i < NMAIN else 190.), tpd[i] + (0, 0, .25), .12
            e *= fk * (.10 + .90 * gece) * wgt[int(idx[j])]
        l.energy = e
    for d_ in DEST:
        a = (st - d_['at']) * d_['slow']
        if 0 <= a < 2:
            ev.append((d_['imp'] + (0, 0, 1.), 90000 * math.exp(-a / .16) + 9000 * math.exp(-a / .7)))
    for ti, pi in IMPACT:
        a = st - ti
        if 0 <= a < 1.2:
            ev.append((pi + (0, 0, 1.6), 42000 * math.exp(-a / .13) + 3500 * math.exp(-a / .5)))
    ev.sort(key=lambda x: -x[1] / (np.linalg.norm(x[0] - C - F_ * 15) ** 2 + 80))
    for j in range(NDY):
        l, o = lamps[NST + j]
        l.energy, l.shadow_soft_size = 0., .6
        if j < len(ev):
            o.location, l.energy = ev[j][0], ev[j][1]


# ================================================================ ses için olay listesi (film saniyesi)
def olaylar(path):
    import json
    ev_ = []

    def add(tur, st, p, g):
        t = film_t(st)
        if not 0 <= t < Z.END:
            return
        pc, q, _, _ = camera(t)
        d = Vector(p) - pc
        ev_.append([tur, round(t, 4), round(d.length, 1), round(float((q.inverted() @ d).normalized().x), 3), g])
    for b in BALLS:
        add('firlat', b['t0'], b['p0'], 1.)
        add('vizilti', b['t1'] - .9, ball_at(b, b['t1'] - .4), 1.)
    for d_ in DEST:
        add('yikim', d_['at'], d_['p'], 1.)
    for t, p in IMPACT:
        add('patlama', t, p, 1.)
    for t, x, y, kill in W['hits']:
        add('darbe', t, (x, y, gz((x, y)) + 1), float(kill))
    json.dump(dict(olay=ev_, kesme=[]), open(path, 'w'))
    print('olay', len(ev_), flush=True)


if 'olay' in OPT:
    olaylar(OPT['olay'])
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
