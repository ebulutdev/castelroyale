# KIŞ SANCAĞI — 30 sn'lik dikey viral kanca filmi (film.py'nin ada/ordu/savaş motoru üzerine; zaman: zaman4.py)
#   blender -b -P film4.py -- --dunya=dunya.npz --out=MUTLAK_klasör [--frames=a-b] [--step=n] [--list=..] [--scale=100] [--samples=64] [--resume]
import bpy, sys, os, math, time
import numpy as np
from mathutils import Vector, Quaternion, Matrix
D = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, D)
import zaman as Z, zaman4 as F, asker as A, yapi as Y, malzeme as ML, doga as DG, anim4 as AN
AN.install()            # ağırlıklı saldırı (hit-stop), pompa sevinç, sinüssüz bekleme, gecikmeli pelerin
from zaman import BAR, BEAT, bar, ss

OPT = dict(a[2:].split('=', 1) if '=' in a else (a[2:], '1') for a in sys.argv[sys.argv.index('--') + 1:] if a.startswith('--'))
W_ = np.load(OPT['dunya'])
W = {k: W_[k] for k in W_.files}
TH = W['TH']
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


# ================================================================ zaman bükme (ağır çekim, hep tam ölçüye oturur)
def S0(t):
    """eski filmin saniyesi → savaş simülasyonu saniyesi (olayların sim saatini bulmak için)"""
    a, b = bar(21), bar(23)
    if t <= a:
        return t
    if t <= b:
        return a + (t - a) * .5
    return t - BAR


SIMBAR = lambda b: S0(bar(b))
S = F.S                 # yeni film saniyesi → sim saniyesi (çekime göre)

# ================================================================ sahne
bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
air = ML.make_air()
# sonbahar ayarı: malzemelerin okuduğu ortak 'Hava' grubuna 'Guz' çıkışı
ML.AIR.interface.new_socket(name='Guz', in_out='OUTPUT', socket_type='NodeSocketFloat')
_gv = ML.AIR.nodes.new('ShaderNodeValue')
ML.AIR.links.new(_gv.outputs[0], [n_ for n_ in ML.AIR.nodes if n_.type == 'GROUP_OUTPUT'][0].inputs['Guz'])
air['Guz'] = _gv.outputs[0]
# ---- ışık (film saniyesi). K(yükseklik, güneş, güneş rengi, ay, ufuk, alt, orta, tepe, bulut, dünya, poz, sis rengi, sis, gök, kar, yağış, gece)
_K = DG.K
TIPI0 = _K(-6, 0., (1., .25, .1), .55, (.085, .090, .115), (.070, .076, .100), (.040, .048, .075), (.016, .020, .040), (.12, .12, .15), .55, 1.18, (.070, .076, .098), .0042, .92, .90, 1., 1.)
GECE_ACIK = _K(-6, 0., (1., .25, .1), .95, (.050, .062, .105), (.036, .050, .092), (.018, .028, .062), (.006, .011, .030), (.07, .085, .13), .46, 1.15, (.040, .052, .085), .00115, .55, .90, .55, 1.)
GECE_KULE = _K(-6, 0., (1., .25, .1), .80, (.050, .062, .105), (.036, .050, .092), (.018, .028, .062), (.006, .011, .030), (.07, .085, .13), .46, 1.12, (.045, .056, .088), .0022, .62, .88, .70, 1.)
GUZ = _K(5.8, 4.6, (1., .52, .24), 0., (1.0, .46, .17), (.84, .40, .26), (.34, .29, .42), (.10, .15, .33), (1., .46, .22), .92, .98, (.95, .46, .20), .0012, .32, 0., 0., .40)
GUZ2 = _K(3.4, 3.6, (1., .42, .16), .02, (.98, .36, .13), (.70, .28, .24), (.24, .20, .34), (.06, .10, .24), (.92, .34, .18), .78, 1.0, (.74, .32, .17), .0013, .36, 0., 0., .62)
ALACA = _K(.4, .9, (1., .26, .09), .25, (.42, .17, .15), (.24, .14, .21), (.085, .095, .20), (.028, .045, .12), (.34, .18, .22), .60, 1.12, (.22, .14, .19), .0017, .48, .30, .30, .85)
GECE_KAR = _K(-5, 0., (1., .25, .1), .74, (.052, .064, .108), (.040, .054, .096), (.020, .031, .064), (.007, .012, .032), (.075, .090, .14), .46, 1.12, (.050, .062, .098), .0024, .62, .86, .75, 1.)
SAVAS_ = _K(-5, 0., (1., .25, .1), .66, (.060, .062, .088), (.046, .052, .080), (.022, .030, .056), (.008, .012, .028), (.085, .082, .11), .50, 1.16, (.050, .052, .074), .0030, .72, .90, .92, 1.)
FINAL_ = _K(-5, 0., (1., .25, .1), .58, (.070, .066, .085), (.054, .054, .075), (.028, .032, .052), (.010, .014, .028), (.09, .085, .105), .50, 1.20, (.056, .056, .074), .0019, .80, .92, 1., 1.)
KIS = _K(-1.2, .25, (1., .40, .22), .45, (.30, .30, .40), (.20, .22, .33), (.09, .12, .22), (.03, .05, .12), (.26, .27, .34), .62, 1.10, (.20, .22, .30), .0019, .62, .92, .62, .78)
_e = .001
_T = F.SHOT_T
DG.ISIK = [(0., TIPI0), (.30, TIPI0), (1.05, GECE_ACIK), (F.O0 - _e, GECE_ACIK),
           (F.O0, GUZ), (F.M_ALACA - .45, GUZ2), (F.M_ALACA + .35, ALACA), (F.M_KAR + .2, ALACA), (F.M_KIS + .3, KIS),
           (F.M_GECE - .05, KIS), (F.M_GECE + .45, GECE_KAR), (F.DROP - _e, GECE_KAR),
           (F.DROP, SAVAS_), (_T['final'][0] + .3, SAVAS_), (_T['final'][0] + 2.2, FINAL_), (F.END + 1, FINAL_)]


def guz_of(t):
    """sonbahar ağırlığı: orbitin başında 1, alacakaranlıktan kara söner"""
    if t < F.O0:
        return 0.
    return 1. - ss(F.M_ALACA - .2, F.M_KAR + .4, t)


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
    key = f'kale{k}' if t == 'kale' else str(t)
    g = None if key in cache else (Y.kale(k) if t == 'kale' else BLD[str(t)]())
    o, fr = place(key, g, x, y, z - .05, a, k)
    bobj.append((str(t), k, o, np.array((x, y, z)), a, fr))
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
CHEER = {3: (bar(5.5), bar(8.5)), 2: (bar(5), bar(6))}          # selam duruşu yapan krallıklar (film sn)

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
# kahraman gülle: 4. krallıktan 3. krallığın ateş kulesine
hc = near_cat(4, 1)
far = max((-1, 1), key=lambda s: np.linalg.norm(find('ates', 3, s)[3][:2] - hc['piv'][:2]))
TA = bar(19)
imp = destroy('ates', 3, far, TA, hc['piv'], slow=.55)
HERO = fire_at(hc, TA, imp, bar(19) - bar(17), .16, True)
TB = SIMBAR(24)
c2 = near_cat(7, -1)
s2 = min((-1, 1), key=lambda s: np.linalg.norm(find('ates', 6, s)[3][:2] - c2['piv'][:2]))
impB = destroy('ates', 6, s2, TB, c2['piv'], slow=.8)
fire_at(c2, TB, impB, 2.6, .24, True)
TC_ = SIMBAR(26)
c3 = near_cat(2, 1)
s3 = min((-1, 1), key=lambda s: np.linalg.norm(find('ates', 1, s)[3][:2] - c3['piv'][:2]))
fire_at(c3, TC_, destroy('ates', 1, s3, TC_, c3['piv']), 2.6, .24, True)
# yaylım: her yarım ölçüde birkaç mancınık; gülleler kule önlerine ve meydana düşer
IMPACT = []
r2 = np.random.default_rng(3)
tb = bar(17) + 2 * BEAT
last = {}
j = 0
while tb < 50:
    for _ in range(2 + (j % 2)):
        free = [c for c in cats if not c['shots'] or min(abs(tb - 2.8 - q) for q in c['shots']) > 6.5]
        if not free:
            break
        c = free[r2.integers(len(free))]
        k2 = (c['k'] + r2.choice((2, 3, 4, 5, 6))) % 8 if j % 3 else (c['k'] + r2.choice((1, 7))) % 8
        tg = P3(k2, r2.uniform(-55, 55), r2.uniform(76, 100), .2) if r2.random() < .55 else np.array((*(L2(k2, r2.uniform(-40, 40), r2.uniform(150, 200))), 0))
        tg[2] = float(H(tg[0], tg[1])[0]) + .1
        fire_at(c, tb, tg, r2.uniform(2.5, 3.2), r2.uniform(.20, .30))
        IMPACT.append((tb, tg))
        fires.append([tg, r2.uniform(.9, 1.7), tb + .1, 1e9])
    tb += BEAT * 1.0
    j += 1
ball_me = DG.rockmesh(77, ML.M['coal'])
bobs = [obj(ball_me, 'savas', (0, 0, -50), 0, .62 if b['hero'] else .5) for b in BALLS]
print('mancınık', len(cats), 'gülle', len(BALLS), 'yıkım parçası', len(CH), round(time.time() - t_start), 'sn', flush=True)

# ================================================================ oklar
AR = []
r3 = np.random.default_rng(11)
srcA = np.flatnonzero((W['kind'] == KINDS.index('archer')))
srcT = NU + np.arange(NP)
for b in range(16, 31):
    tr = bar(b) + 0.0
    if b < 20:
        s = r3.choice(srcA, 420, replace=False)
        p0 = p0z[s] + (0, 0, 1.55)
        tgk = uking[s]
        rad = np.interp(tr, [bar(16), bar(20)], [78, 52])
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
    if t0 > 0 or s > 1.2:
        a, b = max(t0, 0), min(t1, 50)
        n = int((b - a) / (.22 if t0 > 0 else .5))
        if n > 0:
            emit(np.repeat(np.asarray(p)[None], n, 0) + r3.normal(0, .25 * s, (n, 3)) + (0, 0, 1.2 * s), r3.normal(0, .3, (n, 3)) + (0, 0, 1.5), np.linspace(a, b, n), r3.uniform(3, 5.5, n), .5 * s, 2.5 * s, .30 if t0 > 0 else .16, .05, 0, .5, .8, 1.)
            n *= 2
            emit(np.repeat(np.asarray(p)[None], n, 0) + r3.normal(0, .3 * s, (n, 3)) + (0, 0, .6 * s), r3.normal(0, .8, (n, 3)) + (0, 0, 3.0), r3.uniform(a, b, n), r3.uniform(.7, 2.2, n), .011, .006, .9, r3.random(n), 2, .5, 1.2, 1.2)
# koşan ve dövüşen askerlerin savurduğu kar/toz
fr_ = np.arange(int((Z.SAVAS - Z.bar(12)) * 30) , NFS, 11)
for f in fr_:
    v = (W['p'][min(f + 1, NFS - 1)] - W['p'][f]) * 30
    sp = np.hypot(*v.T)
    m = np.flatnonzero((sp > 3.0) & (r3.random(NU) < np.where(cavm[:NU], .95, .34)))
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


def path(pts, w):
    """Catmull-Rom yol, w 0..1"""
    p = np.asarray(pts, float)
    n = len(p) - 1
    x = np.clip(w, -.2, 1.2) * n
    i = int(np.clip(math.floor(x), 0, n - 1))
    u = x - i
    a, b, c, d = p[max(i - 1, 0)], p[i], p[i + 1], p[min(i + 2, n)]
    if i == 0:
        a = 2 * b - c
    if i + 2 > n:
        d = 2 * c - b
    return .5 * (2 * b + (c - a) * u + (2 * a - 5 * b + 4 * c - d) * u ** 2 + (3 * b - a - 3 * c + d) * u ** 3)


def beatw(w, nb, k=.45):
    """Vuruşlarda atılan, aralarda süzülen ilerleme"""
    b = w * nb
    return (b - k * math.sin(TAU * b) / TAU) / nb


def s_intro(w, t):
    """Gün batımı: denizin üstünden donanmanın arasından, falezden yukarı, kalenin yanından adanın içine"""
    k = 0
    r = lambda y, x, z: np.array((*L2(k, x, y), z))
    e = w * .80 + .20 * w ** 2
    p = path([r(-205, 34, 5.5), r(-150, 24, 7), r(-102, 12, 15), r(-70, -14, 42), r(-44, -50, 60), r(-8, -60, 62)], e)
    l = path([r(-60, 0, 24), r(-30, 0, 26), r(0, 2, 34), r(30, 8, 34), r(90, 20, 16), r(170, 20, 0)], e)
    return p, l, 20


def s_wall(w, t):
    """Savunma hattı boyunca kulelerin önünden geçiş"""
    k, w = 1, beatw(w, 4)
    x = lerp(-70, 4, w)
    return P3(k, x, 100 - 8 * w, 7.5 + 2 * w), P3(k, x + 30, 72, 9.5), 19


def s_ranks(w, t):
    """Ön saf boyunca kayış: mızraklı duvarı, arkasında bloklar ve kale"""
    k, w = 2, beatw(w, 4)
    return P3(k, lerp(-29, -9, w), lerp(144.5, 143.4, w), lerp(2.2, 3.2, w)), P3(k, lerp(-16, 3, w), 130, 1.0), 23


def s_orbit(w, t):
    """Selam duran ordunun çevresinde 360° — kılıçlar her vuruşta kalkar"""
    k = 3
    b = beatw(w, 8, .6)
    a = TH[k] + math.pi + .35 + TAU * b
    c = P3(k, 0, 133, 0)
    r = 18.5 - 4 * math.sin(math.pi * w)
    q = c + v3(math.cos(a) * r, math.sin(a) * r, 0)
    return v3(q[0], q[1], float(H(q[0], q[1])[0]) + 5.0 + 1.6 * math.sin(math.pi * w)), c + v3(0, 0, 1.2), 20


def s_keep(w, t):
    """Kale kapısından sancaklar boyunca baş kuleye yükseliş"""
    k, w = 4, beatw(w, 4)
    return P3(k, lerp(14, 24, w), lerp(84, 70, w), lerp(6, 44, w)), P3(k, lerp(1, -2, w), lerp(44, -6, w), lerp(10, 40, w)), 19


def s_coast(w, t):
    """Kale arkası: falezler ve deniz kıyısı"""
    k, w = 5, beatw(w, 4)
    a = lerp(-.36, .02, w)
    r = RING + lerp(106, 84, w)
    q = v3(math.cos(TH[k] + a) * r, math.sin(TH[k] + a) * r, lerp(20, 33, w))
    return q, P3(k, lerp(8, 0, w), lerp(-18, 4, w), lerp(12, 24, w)), 20


def s_cat(w, t):
    """Top kulesinin çevresinde yay: trebuşe, okçular, yanan mangallar"""
    k, w = 6, beatw(w, 4)
    c = P3(k, 43, 72, 0)
    a = TH[k] + math.pi + lerp(1.15, -.35, w)
    return c + v3(math.cos(a) * 19, math.sin(a) * 19, lerp(12.5, 17, w)), c + v3(0, 0, 11.4), 20


def s_over(w, t):
    """Kapının üstünden ordunun sancaklarına dalış"""
    k, w = 7, beatw(w, 4)
    q = path([(-13, 48, 42), (-6, 78, 37), (3, 108, 9)], w)
    return P3(k, *q), P3(k, lerp(0, 1, w), lerp(104, 160, w), lerp(3, 3, w)), 20


def s_rise(w, t):
    """Karanlık: yürüyen safların önünden başlar, geri geri yükselir; önce ordu, sonra komşu krallıklar, sonra bütün ada"""
    e = w * w * (3 - 2 * w) * .5 + .5 * w ** 2
    a = TH[1] + .75 * e
    r = lerp(109, 56, e)
    z = BASE + 1.9 + 42 * e ** 1.15
    return v3(math.cos(a) * r, math.sin(a) * r, z), lerp(P3(1, 1, 124, 2.2), v3(math.cos(TH[1] + .12 * w) * 134, math.sin(TH[1] + .12 * w) * 134, BASE), ss(.1, .9, w)), lerp(23, 18, e)


def s_fire(w, t):
    """Yerdeki mancınığın yanından ilk ateş"""
    c = min((q for q in cats if q['k'] == 4 and q['yer']), key=lambda q: abs(q['x'] + 20)) if 0 else hc
    a = c['a'] + math.pi / 2
    f, s = v3(math.cos(a), math.sin(a), 0), v3(math.cos(c['a']), math.sin(c['a']), 0)
    g = c['piv'] - v3(0, 0, 5.2 * c['s'])
    w2 = beatw(w, 4, .3)
    return g - f * lerp(17, 12.5, w2) - s * lerp(9.5, 6.5, w2) + v3(0, 0, lerp(2.2, 4.2, w2)), g + f * lerp(1, 10, w2) + v3(0, 0, lerp(5.5, 10.5, w2)), 19


def s_ball(w, t):
    """Yanan güllenin yanında, hücum eden orduların üstünden"""
    st = S(t)
    b = ball_at(HERO, st)
    b2 = ball_at(HERO, st - .16)
    d = HERO['p1'] - HERO['p0']
    d[2] = 0
    d /= np.linalg.norm(d)
    sd = v3(-d[1], d[0], 0)
    ext = ss(.5, 0, st - HERO['t0'])
    p = b2 - d * (9.5 + 8 * ext) + sd * lerp(9.5, 6.5, w) + v3(0, 0, lerp(1.5, 4.0, w))
    return p, lerp(b, HERO['p1'], .04 + .14 * w) + v3(0, 0, -2.5), 19


def s_tower(w, t):
    """İsabet: kule taş taş dağılır, önünde ağır yay"""
    d_ = DEST[0]
    c, k = d_['p'], 3
    x = float((c[:2] - L2(k, 0, 0)) @ np.array((math.cos(TH[k] + math.pi / 2), math.sin(TH[k] + math.pi / 2))))
    sg = math.copysign(1, x)
    return P3(k, x + sg * lerp(9, 1, w), 72 + lerp(25, 21, w), lerp(14.5, 11.5, w)), c + v3(0, 0, lerp(9.0, 6.5, w)), 20


SEAM = (W['mids'][2], 60.)


def _hot(t, r0=30, r1=75, sect=None):
    """Dövüşün en yoğun olduğu nokta"""
    m = (W['hits'][:, 0] > t - .6) & (W['hits'][:, 0] < t + 1.2)
    h = W['hits'][m][:, 1:3]
    if sect is not None:
        a = (np.arctan2(h[:, 1], h[:, 0]) - sect + math.pi) % TAU - math.pi
        h = h[np.abs(a) < .22]
    r = np.hypot(*h.T)
    h = h[(r > r0) & (r < r1)]
    if not len(h):
        return np.array((math.cos(SEAM[0]) * 60, math.sin(SEAM[0]) * 60))
    dd = np.hypot(h[:, None, 0] - h[None, :, 0], h[:, None, 1] - h[None, :, 1])
    return h[(dd < 6).sum(1).argmax()]


HOT1 = _hot(SIMBAR(20) + .8, 40, 95, W['mids'][1])
HOT2 = _hot(SIMBAR(22), 30, 90, W['mids'][4])
HOT3 = _hot(SIMBAR(25) + .8, 20, 70, W['mids'][6])
gz = lambda p: float(H(p[0], p[1])[0])
for h_, dst in ((HOT1, 6.5), (HOT2, 11.), (HOT3, 6.)):          # savaş alanında yanan enkazlar: dövüşü aydınlatır
    u_ = h_ / np.linalg.norm(h_)
    n_ = np.array((-u_[1], u_[0]))
    for a_, b_, s_ in ((dst, 5., 1.5), (dst * .6, -8., 1.3), (-dst * 1.1, 11., 1.2), (dst * 1.6, -15., 1.6)):
        q_ = h_ + u_ * a_ + n_ * b_
        fires.append([np.array((*q_, gz(q_) + .05)), s_, Z.SAVAS + 2.5, 1e9])


# ================================================================ KIŞ SANCAĞI eklemeleri
# ---- karakol yeri: ilk çarpışma odağının (HOT1) yanında, ova üstünde
_u1 = HOT1 / np.linalg.norm(HOT1)
_n1 = np.array((-_u1[1], _u1[0]))
KXY = HOT1 + _n1 * 13.0 - _u1 * 4.0
KZ = gz(KXY) - .15
KP = np.array((*KXY, KZ))
KK = int(np.argmin(np.abs((TH - math.atan2(KXY[1], KXY[0]) + math.pi) % TAU - math.pi)))      # en yakın krallığın rengi
KA = math.atan2(-_u1[1], -_u1[0])          # sancak yüzü ada ortasına (dalışın geldiği yöne) bakar
for o_ in [o_ for o_ in coll('doga').objects if o_.data in cams or o_.data in rks]:
    if math.hypot(o_.location.x - KXY[0], o_.location.y - KXY[1]) < 26:
        bpy.data.objects.remove(o_, do_unlink=True)
PLAT_Z = 2.2


def karakol_kaide():
    g = Y.G(510)
    g.box((0, 0, PLAT_Z / 2 - .4), (2.9, 2.9, PLAT_Z / 2 + .4), 'stone', taper=.88)
    g.box((0, 0, PLAT_Z + .06), (2.62, 2.62, .08), 'trim')
    e = 2.45
    for p0, p1 in (((-e, -e), (e, -e)), ((e, -e), (e, e)), ((e, e), (-e, e)), ((-e, e), (-e, -e))):
        g.crenels(p0, p1, PLAT_Z + .1, w=.62, gap=.5, h=.78, t=.22)
    for i in range(4):          # ön basamaklar
        z1 = PLAT_Z * (i + 1) / 4
        g.box((3.25 + .55 * (3 - i) - .3, 0, z1 / 2), (.32, .95, z1 / 2), 'stone', off=i)
    g.rev([(.62, PLAT_Z), (.55, PLAT_Z + .55), (.42, PLAT_Z + .62), (.01, PLAT_Z + .62)], 'stone', (0, 0), 20)
    for x, y in ((1.75, 1.75), (-1.75, 1.75), (1.75, -1.75), (-1.75, -1.75)):
        g.brazier((x, y, PLAT_Z + .1), .62)
    for x, y in ((4.6, 2.3), (4.6, -2.3)):
        g.brazier((x, y, 0), .85)
    for x, y in ((-2.45, -2.45), (2.45, 2.45), (-2.45, 2.45)):      # köşe flamaları
        g.beam((x, y, PLAT_Z), (x, y, PLAT_Z + 4.2), .09, 'timber')
        g.rev([(.07, PLAT_Z + 4.2), (.0, PLAT_Z + 4.6)], 'gold', (x, y), 8)
    for i in range(16):         # kazık çit
        a = TAU * i / 16
        if abs((a + math.pi) % TAU - math.pi) < .5:
            continue
        p = np.array((math.cos(a) * 6.3, math.sin(a) * 6.3))
        g.beam((*p, -.4), (*(p * 1.07), 1.55), .17, 'timber')
    return g.done()


def karakol_direk():
    g = Y.G(511)
    g.beam((0, 0, -.6), (0, 0, 13.2), .34, 'timber')
    for z in (1.0, 6.0, 11.6):
        g.box((0, 0, z), (.21, .21, .09), 'iron')
    g.beam((-2.15, 0, 12.45), (2.15, 0, 12.45), .2, 'timber')
    for x in (-2.25, 2.25):
        g.rev([(.0, 12.27), (.16, 12.36), (.16, 12.54), (.0, 12.63)], 'gold', (x, 0), 10)
    g.rev([(.2, 13.15), (.24, 13.35), (.11, 13.5), (.16, 13.62), (.0, 14.55)], 'gold', (0, 0), 14)
    return g.done()


g_ = karakol_kaide()
kaide = obj(ML.build_mesh('karakol', g_, m_yp), 'yapi', KP, KA, color=KC[KK])
_ca, _sa = math.cos(KA), math.sin(KA)
_kw = lambda p: KP + np.array((_ca * p[0] - _sa * p[1], _sa * p[0] + _ca * p[1], p[2]))
DIKILDI_SIM = F.S(F.DIKILDI) + .02
K_FIRE0 = len(fires)
for p_, s_ in g_['fires']:
    fires.append([_kw(p_), s_ * 1.05, DIKILDI_SIM + .25 * np.random.default_rng(len(fires)).random(), 1e9])
K_FIRE1 = len(fires)
pivot = bpy.data.objects.new('direk_eksen', None)
pivot.location = _kw((0, 0, PLAT_Z + .55))
pivot.rotation_mode = 'XYZ'
coll('yapi').objects.link(pivot)
direk = obj(ML.build_mesh('direk', karakol_direk(), m_yp), 'yapi', (0, 0, 0), 0, color=KC[KK])
direk.parent = pivot


def mat_sancak():
    """Karakol sancağı: koyu krallık mavisi yün, altın kenar şeridi, altın güneş arması (hafif ışır)"""
    n = ML.N('k_sancak')
    uv = n.sep(n.attr('uv'))
    x = n.math('MULTIPLY', n.math('SUBTRACT', uv[0], .5), 3.7)          # metre
    y = n.math('MULTIPLY', uv[1], 6.6)
    p = n.pos()
    cx, cy = x, n.math('SUBTRACT', y, 2.35)
    r = n.vm('LENGTH', n.comb(cx, cy, 0.), out=1)
    an = n.math('ARCTAN2', cy, cx)
    ray = n.math('MULTIPLY', n.rng(n.math('COSINE', n.math('MULTIPLY', an, 12.)), .55, 1.), n.rng(r, 1.42, 1.0))
    ray = n.math('MULTIPLY', ray, n.rng(r, .72, .82))
    disc = n.math('MAXIMUM', n.rng(r, .74, .70), n.math('MULTIPLY', n.rng(r, .55, .51, 0., 1.), 0.))
    ring = n.math('MULTIPLY', n.rng(r, .86, .82), n.rng(r, .78, .82))
    kenar = n.math('MAXIMUM', n.math('MAXIMUM', n.rng(uv[0], .06, .045), n.rng(uv[0], .94, .955)), n.rng(uv[1], .05, .035))
    kenar2 = n.math('MAXIMUM', n.math('MULTIPLY', n.rng(uv[0], .10, .09), n.rng(uv[0], .075, .085)), n.math('MULTIPLY', n.rng(uv[0], .90, .91), n.rng(uv[0], .925, .915)))
    gold = n.math('MINIMUM', n.math('MAXIMUM', n.math('MAXIMUM', ray, disc), n.math('MAXIMUM', ring, n.math('MAXIMUM', kenar, kenar2))), 1.)
    bl = n.noise(p, 3.2, 6, .6)
    base = n.mix(n.rng(bl, .3, .75), (.010, .030, .16), (.022, .060, .27))
    wv = n.noise(n.vm('MULTIPLY', p, (60, 60, 4)), 1., 2)
    base = n.mix(n.math('MULTIPLY', wv, .25), base, (.004, .012, .07))
    c = n.mix(gold, base, n.mix(n.noise(p, 9), (.80, .56, .18), (.95, .72, .30)))
    bs = n.surf(c, n.mixf(gold, .82, .30), n.mixf(gold, 0., .85), n.bump(n.math('ADD', wv, n.math('MULTIPLY', gold, 2.)), .25, .01), snow=.35, sheen=.35)
    n.set(bs.inputs['Emission Color'], (1., .66, .26))
    n.set(bs.inputs['Emission Strength'], n.math('MULTIPLY', gold, n.math('MULTIPLY_ADD', n.air('Islak'), 1.6, .15)))
    return n.m


M_SANCAK = mat_sancak()
SFN = 24


def sancak_mesh(i):
    """Çapraz direkten sarkan kırlangıç kuyruklu gonfalon (yerel: x genişlik, -z boy, y kumaş normali)"""
    n, m = 15, 26
    u, v = np.linspace(0, 1, n)[:, None], np.linspace(0, 1, m)[None]
    ph = TAU * i / SFN
    Wd, L = 3.6, 6.6
    tail = .26 * (1 - np.abs(2 * u - 1))
    lc = L * (1 - tail)
    wave = (.32 * v ** 1.2 * np.sin(v * 5.2 - ph + u * 2.4) + .10 * np.sin(u * 9.4 + ph) * (.3 + v) + .06 * v * np.sin(v * 13 - 2 * ph))
    P = np.stack([(u - .5) * Wd * (1 - .06 * v * np.sin(ph + v * 3)) + 0 * v, .30 + wave, -v * lc + .05 * np.sin(u * 7 + ph) * v], -1)
    P[..., 2] += 12.3
    ix = np.arange(n * m).reshape(n, m)
    f = np.stack([ix[:-1, :-1], ix[1:, :-1], ix[1:, 1:], ix[:-1, 1:]], -1).reshape(-1, 4)
    uv = np.stack([u + 0 * v, v * lc / L], -1).reshape(-1, 2)
    return ML.to_mesh(f'k_sancak{i}', P.reshape(-1, 3), f, np.zeros(len(f)), [M_SANCAK], None, uv, smooth=True, sharp=0)


SM = [sancak_mesh(i) for i in range(SFN)]
kumas = obj(SM[0], 'yapi', (0, 0, 0), 0, color=KC[KK])
kumas.parent = pivot
pivot.rotation_euler = (0, 0, KA - math.pi / 2)


def direk_aci(t):
    """direk yatıktan dikilir: yay gibi oturur. 0 = dik"""
    if F.SHOTS[F.shot_i(t)][0] != 'orbit' or t >= F.DIKILDI + 1.2:
        return 0.
    if t < F.KALK0:
        return math.radians(84)
    u = (t - F.KALK0) / (F.DIKILDI - F.KALK0)
    if u < 1:
        return math.radians(84) * (1 - (u ** 2.1) * (3 - 2 * u))
    d = t - F.DIKILDI
    return -math.radians(3.2) * math.exp(-d * 4.5) * math.sin(d * 19)


def acilim(t):
    if F.SHOTS[F.shot_i(t)][0] != 'orbit':
        return 1.
    return .14 + .86 * ss(F.DIKILDI + .02, F.DIKILDI + .55, t)


# ---- altın şifa halkası: araziye yapışık kutupsal ağ
NR, NA, RMAX = 44, 120, 26.
rr_ = np.linspace(0, 1, NR) ** 1.15 * RMAX
aa_ = np.linspace(0, TAU, NA + 1)
RR, AA = np.meshgrid(rr_, aa_, indexing='ij')
PX, PY = KXY[0] + RR * np.cos(AA), KXY[1] + RR * np.sin(AA)
PZ = H(PX.ravel(), PY.ravel()).reshape(PX.shape) + .07
PZ = np.where(RR < 3.3, np.maximum(PZ, KZ + PLAT_Z + .1), PZ)
ix = np.arange(NR * (NA + 1)).reshape(NR, NA + 1)
f_ = np.stack([ix[:-1, :-1], ix[1:, :-1], ix[1:, 1:], ix[:-1, 1:]], -1).reshape(-1, 4)


def mat_halka():
    n = ML.N('k_halka')
    uv = n.sep(n.attr('uv'))
    r = uv[0]
    Rv = n.n('ShaderNodeValue')
    Gv = n.n('ShaderNodeValue')
    p = n.pos()
    nz = n.noise(p, .22, 5, .6, w=n.math('MULTIPLY', n.air('Saat'), .25))
    d = n.math('SUBTRACT', r, Rv.outputs[0])
    front = n.math('MULTIPLY', n.rng(n.math('ABSOLUTE', d), .07, 0.), 1.)
    inside = n.math('MULTIPLY', n.rng(d, .02, -.25), n.rng(r, .0, .12))
    rune = n.rng(n.math('SINE', n.math('ADD', n.math('MULTIPLY', r, 80.), n.math('MULTIPLY', nz, 9.))), .4, 1., .55, 1.)
    edge = n.math('MULTIPLY', n.rng(n.math('ABSOLUTE', n.math('SUBTRACT', r, n.math('MULTIPLY', Rv.outputs[0], .93))), .012, 0.), .3)
    strg = n.math('ADD', n.math('MULTIPLY', front, 5.0), n.math('ADD', n.math('MULTIPLY', inside, n.math('MULTIPLY_ADD', rune, .55, .30)), edge))
    strg = n.math('MULTIPLY', n.math('MULTIPLY', strg, n.math('MULTIPLY_ADD', nz, 1.1, .2)), Gv.outputs[0])
    strg = n.math('MULTIPLY', strg, n.rng(r, 1., .9))
    em = n.n('ShaderNodeEmission')
    n.set(em.inputs[0], n.mix(n.rng(front, 0, 1), (1., .52, .15), (1., .80, .45)))
    n.set(em.inputs[1], n.math('MULTIPLY', strg, 3.2))
    al = n.math('MINIMUM', n.math('MULTIPLY', strg, .55), .85)
    tr, mx, o = n.n('ShaderNodeBsdfTransparent'), n.n('ShaderNodeMixShader'), n.n('ShaderNodeOutputMaterial')
    n.set(mx.inputs[0], al)
    n.t.links.new(tr.outputs[0], mx.inputs[1])
    n.t.links.new(em.outputs[0], mx.inputs[2])
    n.t.links.new(mx.outputs[0], o.inputs[0])
    return n.m, Rv.outputs[0], Gv.outputs[0]


M_HALKA, HALKA_R, HALKA_G = mat_halka()
hme = ML.to_mesh('halka', np.stack([PX, PY, PZ], -1).reshape(-1, 3), f_, np.zeros(len(f_)), [M_HALKA], None,
                 np.stack([RR / RMAX, AA / TAU], -1).reshape(-1, 2), smooth=True, sharp=0)
halka = obj(hme, 'efekt')
halka.visible_shadow = False
for v_ in ('visible_diffuse', 'visible_glossy'):
    pass
_al = bpy.data.lights.new('altin', 'POINT')
_al.color, _al.shadow_soft_size = (1., .70, .34), 2.6
altin = bpy.data.objects.new('altin', _al)
altin.location = KP + np.array((0, 0, 3.4))
coll('isik').objects.link(altin)


def halka_of(t):
    """(yarıçap 0..1, parlaklık)"""
    if F.SHOTS[F.shot_i(t)][0] == 'orbit':
        if t < F.HALKA:
            return 0., 0.
        u = t - F.HALKA
        R_ = .08 + .92 * (1 - math.exp(-u * 2.1))
        g = 1.25 * math.exp(-u * 1.6) + .55 + .08 * math.sin(clockF(t) * 3.1)
        return R_, g
    if t < F.SHOTS[1][1]:
        return 1., .55 + .08 * math.sin(t * 3.1)
    return 1., .62 + .10 * math.sin(t * 3.1)


clockF = F.clock

# ---- sancak muhafızları (yakın plan: kareye özel deri giydirme)
GK = ['knight', 'spear', 'arms', 'torch', 'knight', 'spear', 'banner', 'arms', 'torch', 'knight', 'spear', 'arms']
GUARDS = []
rg = np.random.default_rng(21)
for j, kd in enumerate(GK):
    a = KA + TAU * (j + .5) / len(GK) + rg.uniform(-.12, .12)
    r = rg.uniform(7.4, 9.6) if j % 3 else rg.uniform(4.0, 4.6)
    if r < 5:           # kaidenin önündekiler yere, yanındakiler kaide dışına
        a = KA + (j / len(GK) - .5) * 1.4
        r = 5.9
    p = np.array((KXY[0] + math.cos(a) * r, KXY[1] + math.sin(a) * r))
    o = bpy.data.objects.new('muhafiz', cmesh(KINDS.index(kd), 0, 0))
    o.color = KC[KK]
    coll('asker').objects.link(o)
    me = ML.to_mesh(f'muh{j}', BODY[kd]['V'], BODY[kd]['F'], BODY[kd]['M'], m_as, BODY[kd]['V'], BODY[kd]['UV'])
    GUARDS.append(dict(o=o, kd=kd, p=np.array((*p, gz(p))), yaw_in=a + math.pi + rg.uniform(-.3, .3), yaw_out=a + rg.uniform(-.25, .25), ph=rg.random(), me=me, fl=None))
    if kd == 'banner':
        fo = bpy.data.objects.new('sancak', FM[0])
        fo.color = KC[KK]
        fo.parent = o
        coll('bayrak').objects.link(fo)
        GUARDS[-1]['fl'] = fo


def guard_pose(g, t):
    """film saatine göre muhafızın klibi ve fazı: bekleyiş → sancak dikilince sevinç → kış: kalkan → oklar donar: kalkan yukarı"""
    c = clockF(t)
    kd = g['kd']
    if t < F.DIKILDI + .15:
        return 'idle', (g['ph'] + c / 3.4) % 1, g['yaw_in']
    if t < F.DIKILDI + F.BAR * 1.0:
        return 'cheer', (g['ph'] * .3 + (t - F.DIKILDI) / (F.BEAT * 2)) % 1, g['yaw_in']
    if kd in ('torch', 'banner'):
        return 'idle', (g['ph'] + c / 3.4) % 1, g['yaw_out']
    if t < F.OK_ATES - .3:
        return 'idle', (g['ph'] + c / 3.0) % 1, g['yaw_out']
    u = min(1., max(0., (c - (F.OK_ATES - .3)) / .55))
    return 'block', .5 * u ** .7, g['yaw_out']


# ---- bullet time okları: karakola düşen alevli yaylım (olay saatiyle; orbitte havada donar)
EIMP = F.E(F.DROP)
rb = np.random.default_rng(31)
NOK = 150
enemy_dir = -_u1 if np.linalg.norm(KXY + _u1 * 60) > np.linalg.norm(KXY - _u1 * 60) else _u1
src_ = KXY + enemy_dir[None] * rb.uniform(58, 88, (NOK, 1)) + _n1[None] * rb.uniform(-35, 35, (NOK, 1))
tgt_ = KXY + rb.normal(0, 5.5, (NOK, 2))
OKS = dict(p0=np.c_[src_, H(src_[:, 0], src_[:, 1]) + 1.6], p1=np.c_[tgt_, H(tgt_[:, 0], tgt_[:, 1]) + .05],
           T=rb.uniform(1.45, 1.75, NOK), dl=rb.normal(0, .07, NOK), h=rb.uniform(.20, .28, NOK), fire=rb.random(NOK) < .8)


def oklar(c):
    """olay saati c → (konum, yön, alevli, u)"""
    u = (c - (EIMP + OKS['dl'] - OKS['T'])) / OKS['T']
    m = (u > 0) & (u < 1.0)
    u_ = np.clip(u, 0, 1)
    d = OKS['p1'] - OKS['p0']
    hg = OKS['h'] * np.linalg.norm(d[:, :2], axis=1)
    p = OKS['p0'] + d * u_[:, None] + np.array((0, 0, 1.))[None] * (4 * hg * u_ * (1 - u_))[:, None]
    v = d + np.array((0, 0, 1.))[None] * (4 * hg * (1 - 2 * u_))[:, None]
    v /= np.linalg.norm(v, axis=1)[:, None]
    stuck = (u >= 1) & (u < 1 + 40)
    return p, v, m, stuck, u_


# ---- ek parçacık katmanları
Q_leaf = DG.Quads('yaprak', None, co) if False else None


def mat_yaprak():
    def b_(n, s, q, k):
        x, y = s[0], s[1]
        sh = n.math('ADD', n.math('MULTIPLY', n.math('MULTIPLY', x, x), 2.6), n.math('MULTIPLY', y, y))
        lobe = n.math('MULTIPLY', n.math('ABSOLUTE', n.math('SINE', n.math('MULTIPLY', n.math('ARCTAN2', y, x), 2.5))), .22)
        al = n.math('MULTIPLY', n.rng(n.math('ADD', sh, lobe), 1., .82), k[0], clamp=True)
        vein = n.rng(n.math('ABSOLUTE', x), .05, .0)
        c = n.mix(n.rng(s[2], .33, .40), (.50, .05, .015), n.mix(n.rng(s[2], .66, .73), (.62, .20, .02), (.72, .44, .05)))
        c = n.mix(n.math('MULTIPLY', vein, .4), c, (.25, .10, .02))
        df, tl, mx = n.n('ShaderNodeBsdfDiffuse'), n.n('ShaderNodeBsdfTranslucent'), n.n('ShaderNodeMixShader')
        n.set(df.inputs[0], c)
        n.set(tl.inputs[0], n.mix(1., c, (1.3, 1.0, .6), 'MULTIPLY'))
        mx.inputs[0].default_value = .38
        n.t.links.new(df.outputs[0], mx.inputs[1])
        n.t.links.new(tl.outputs[0], mx.inputs[2])
        return al, mx.outputs[0]
    return DG._alpha_mat('p_yaprak', b_)


def mat_zerre():
    def b_(n, s, q, k):
        r = n.vm('LENGTH', n.comb(s[0], s[1], 0.), out=1)
        em = n.n('ShaderNodeEmission')
        n.set(em.inputs[0], (1., .74, .36))
        n.set(em.inputs[1], n.math('MULTIPLY', k[0], 30.))
        return n.math('MULTIPLY', n.rng(r, 1., 0.), k[0], clamp=True), em.outputs[0]
    return DG._alpha_mat('p_zerre', b_)


Q_leaf = DG.Quads('yaprak', mat_yaprak(), co, True)
Q_mote = DG.Quads('zerre', mat_zerre(), co)
Q_cloud = DG.Quads('bulut', DG.mat_puff('p_bulut', (.16, .17, .21), (.42, .45, .52)), co)
Q_sis = DG.Quads('sis', DG.mat_puff('p_sis', (.20, .23, .30), (.46, .52, .62)), co)
LEAF = np.random.default_rng(41).random((2600, 7))
MOTE = np.random.default_rng(42).random((340, 4))
rc = np.random.default_rng(43)
CL_N = 520
CLOUD = np.c_[rc.normal(0, 1, (CL_N, 2)) * 95, rc.uniform(170, 330, CL_N), rc.uniform(28, 70, CL_N), rc.random(CL_N)]
_ca_ = rc.uniform(-math.pi, math.pi, 900)
_cr_ = np.interp(_ca_, W['grid_a'], W['coast']) + rc.uniform(6, 70, 900)
SIS = np.c_[np.cos(_ca_) * _cr_, np.sin(_ca_) * _cr_, rc.uniform(2, 16, 900), rc.uniform(24, 60, 900), rc.random(900)]


def s_clash(w, t):
    """İki ordunun çarpıştığı hat: alçaktan içine giriş"""
    h = HOT1
    a = math.atan2(h[1], h[0])
    o, s = v3(math.cos(a), math.sin(a), 0), v3(-math.sin(a), math.cos(a), 0)
    g = v3(h[0], h[1], gz(h))
    w2 = beatw(w, 4, .6)
    return g - o * lerp(14, 5.8, w2) + s * lerp(2.5, -1., w2) + v3(0, 0, lerp(4.4, 2.5, w2)), g + o * 3 + v3(0, 0, 1.5), 22


def s_melee(w, t):
    """Savaşın göbeğinde ağır çekim 360°"""
    g = v3(HOT2[0], HOT2[1], gz(HOT2))
    a = 1.0 + TAU * beatw(w, 8, .5)
    r = 8.2 + 1.2 * math.cos(TAU * w)
    return g + v3(math.cos(a) * r, math.sin(a) * r, 2.5 + .9 * math.sin(math.pi * w)), g + v3(0, 0, 1.35), 21


def s_archers(w, t):
    """Surdaki okçuların omzundan savaş meydanı"""
    k = 5
    w2 = beatw(w, 4, .5)
    q = min((p_[0] for p_ in posts if p_[2] == k), key=lambda v: np.hypot(*(v[:2] - L2(k, 16, 72))))
    f = (P3(k, 0, 100, 0) - P3(k, 0, 72, 0))[:2] / 28.
    s_ = v3(f[1], -f[0], 0)
    return q + v3(*(f * lerp(-4.8, -3.6, w2)), lerp(3.2, 3.9, w2)) + s_ * lerp(-3.2, .6, w2), q + v3(*(f * 40), -1.5) + s_ * 5, 20


def s_tower2(w, t):
    d_ = DEST[1]
    c, k = d_['p'], 6
    x = float((c[:2] - L2(k, 0, 0)) @ np.array((math.cos(TH[k] + math.pi / 2), math.sin(TH[k] + math.pi / 2))))
    sg = math.copysign(1, x)
    return P3(k, x + sg * lerp(5.5, 4.0, w), 72 + lerp(19, 24, w), lerp(13, 14.5, w)), c + v3(0, 0, lerp(8.5, 6.5, w)), 20


def s_through(w, t):
    """Dövüşenlerin arasından alçak uçuş"""
    g = v3(HOT3[0], HOT3[1], gz(HOT3))
    a = math.atan2(HOT3[1], HOT3[0])
    o, s = v3(math.cos(a), math.sin(a), 0), v3(-math.sin(a), math.cos(a), 0)
    w2 = beatw(w, 4, .6)
    p = g + s * lerp(-10, 5, w2) - o * 3.5
    return v3(p[0], p[1], gz(p) + 2.9), g + s * lerp(6, 22, w2) + o * 3 + v3(0, 0, 1.6), 20


def s_final(w, t):
    """Çarpışmanın üstünden geri geri yukarı süzülüş: sekiz ordu birbirine girmiş, tipide yalnız ateşler"""
    e = ss(0, 1, w) * .45 + .55 * w ** 1.2
    a = W['mids'][6] + 1.15 * e
    r = lerp(31, -62, e)
    z = BASE + 5.5 + 66 * e
    return v3(math.cos(a) * r, math.sin(a) * r, z), v3(math.cos(a) * lerp(66, 8, e), math.sin(a) * lerp(66, 8, e), BASE + 1), lerp(21, 18, w)


def s_dalis(w, t):
    """KANCA: tipinin içinden kıtaya dalış. Bulutların arasından düşer, sis açılır, karakolun üstüne iner"""
    e = w ** 1.35
    e = e * (1 - .25 * math.sin(math.pi * e) ** 2)
    out = KXY / np.linalg.norm(KXY)
    sd = np.array((-out[1], out[0]))
    q = lambda r, s_, z: np.array((*(KXY + out * r + sd * s_), KZ + z))
    p = path([q(-190, 60, 360), q(-120, 42, 250), q(-62, 26, 120), q(-30, 14, 46), q(-17, 7, 13.5)], e)
    l = path([q(10, 0, 0), q(4, 0, 2), q(0, 0, 4), q(0, 0, 6.5), q(0, 0, 7.5)], ss(0, 1, w))
    return p, l, lerp(16, 20, ss(.5, 1, w))


def s_orbit4(w, t):
    """MERKEZ: sancağın çevresinde tek pivotlu 360°. Ritimle nefes alır: her vuruşta hafif itme, ölçü başında yakınlaşma"""
    n_b = (F.SHOT_T['orbit'][1] - F.SHOT_T['orbit'][0]) / F.BEAT
    bw = beatw(w, n_b, .32)
    a = KA + math.pi + .55 + TAU * 1.02 * bw
    br = math.cos(TAU * ((t - F.O0) / F.BAR)) * .5 + .5          # ölçü boyunca yakınlaşıp uzaklaşan nefes
    r = 15.5 - 3.2 * math.sin(math.pi * w) ** 1.5 + 1.4 * br
    z = 2.4 + 3.6 * math.sin(math.pi * min(w * 1.15, 1)) ** 1.3 + .5 * (1 - br)
    c = KP + v3(math.cos(a) * r, math.sin(a) * r, 0)
    c[2] = gz(c) + z
    l = KP + v3(0, 0, lerp(7.0, 8.0, ss(.3, .7, w)))
    return c, l, 18.5 + 1.5 * br


SHOTS4 = {'dalis': s_dalis, 'orbit': s_orbit4, 'atis': s_fire, 'gulle': s_ball, 'yikim': s_tower, 'carpisma': s_clash, 'girdap': s_melee, 'final': s_final}
SHOTS = [(a, b, SHOTS4[nm]) for nm, a, b, _, _ in F.SHOTS]
CUR = [0.]
SH = [(TA, 1.), (TB, 1.), (TC_ + BAR, .5), (Z.CARPISMA, .7)] + [(b['t0'], .35) for b in BALLS if b is HERO]


def shot_of(t):
    return F.shot_i(t)


def camera(t):
    i = shot_of(CUR[0])
    a, b, fn = SHOTS[i]
    nm = F.SHOTS[i][0]
    p, l, lens = fn(min(max((t - a) / (b - a), 0.), 1.), t)
    p[2] = max(p[2], max(gz(p), 0) + 1.0)
    p, l = Vector(p), Vector(l)
    q = (l - p).to_track_quat('-Z', 'Y')
    # drone el titremesi: yavaş süzülme + ince rüzgâr titreşimi
    p += Vector((math.sin(t * 1.3), math.cos(t * 1.1 + 1), .6 * math.sin(t * 1.7 + 2))) * .05
    yaw = math.radians(.35) * math.sin(t * 2.1) + math.radians(.12) * math.sin(t * 7.3 + 1)
    pit = math.radians(.25) * math.sin(t * 1.7 + 2) + math.radians(.10) * math.sin(t * 9.1)
    roll = math.radians(.5) * math.sin(t * .9 + 1)
    if nm == 'dalis':
        roll += math.radians(9) * math.sin(math.pi * min(t / 3.84, 1)) * (1 - min(t / 3.84, 1))
    # ritim: drop sonrası her vuruşta kısa yakınlaşma (dolly-zoom vuruşu); asıl titreşim post'ta
    if t >= F.DROP:
        u = ((t - F.DROP) % F.BEAT) / F.BEAT
        lens *= 1 + .05 * math.exp(-u * 7) * (1.5 if int((t - F.DROP) / F.BEAT) % 4 == 0 else 1)
    st = S(t)
    for t0, am in SH:
        d = st - t0
        if 0 <= d < 1.1:
            g = am * (1 - d / 1.1) ** 2 * math.radians(2.0)
            pit += g * math.sin(d * 44)
            roll += g * .9 * math.sin(d * 37 + 1)
            yaw += g * .6 * math.sin(d * 51 + 2)
    # kesmelerde savrulma (drop sonrası çekimler)
    if t >= F.DROP:
        d = (t - a) / .14
        if d < 1:
            yaw += math.radians(14) * (1 - max(d, 0)) ** 2.4 * (1 if i % 2 else -1)
        if nm != 'final':
            d = (b - t) / .12
            if d < 1:
                yaw -= math.radians(14) * (1 - max(d, 0)) ** 2.4 * (1 if (i + 1) % 2 else -1)
    q = q @ Quaternion((0, 1, 0), yaw) @ Quaternion((1, 0, 0), pit) @ Quaternion((0, 0, 1), roll)
    return p, q, lens, max((l - p).length, 2.)


cam = bpy.data.objects.new('Kamera', bpy.data.cameras.new('Kamera'))
cam.rotation_mode = 'QUATERNION'
cam.data.clip_start, cam.data.clip_end = .25, 9000
sc.collection.objects.link(cam)
sc.camera = cam

# ---- çim: yalnız alçak çekimlerin geçtiği yerlerde
gm_ = DG.mat_leaf('d_cim', (.085, .115, .030), (.240, .210, .075), snow=.9)
gts = [DG.grass_tile(i, gm_) for i in range(4)]
cells = set()
for f in range(0, F.FRAMES, 4):
    t = f / 30
    CUR[0] = t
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


# ================================================================ KIŞ SANCAĞI: malzeme ayarları ve kare eklemeleri
for o_ in [o_ for o_ in GR if math.hypot(o_.location.x - KXY[0], o_.location.y - KXY[1]) < 5.2]:
    GR.remove(o_)
    bpy.data.objects.remove(o_, do_unlink=True)


def guzle(mat, mode):
    """sonbahar tonu: Base Color'a 'Guz' ağırlıklı sıcak renk karışımı"""
    nt = mat.node_tree
    bs = next(x for x in nt.nodes if x.type == 'BSDF_PRINCIPLED')
    lk = bs.inputs['Base Color'].links
    src = lk[0].from_socket if lk else None
    n = ML.N('', nt)
    if src is None:
        src = tuple(bs.inputs['Base Color'].default_value)
    g = n.air('Guz')
    if mode == 'ground':
        sc_ = n.n('ShaderNodeSeparateColor')
        n.set(sc_.inputs[0], src)
        fac = n.math('MULTIPLY', n.math('MULTIPLY', n.math('SUBTRACT', sc_.outputs[1], sc_.outputs[2]), 9.), g, clamp=True)
        warm = n.mix(n.noise(n.pos(), .05, 4), (.50, .19, .035), (.62, .36, .06))
        tgt = n.mix(.5, n.mix(1., src, (2.2, 1.05, .40), 'MULTIPLY'), n.mix(1., warm, n.mix(1., src, (4., 4., 4.), 'MULTIPLY'), 'MULTIPLY'))
    elif mode == 'leaf':
        rnd = n.n('ShaderNodeObjectInfo').outputs['Random']
        fac = n.math('MULTIPLY', n.rng(rnd, .52, .48, 0., 1.), g)
        tgt = n.mix(n.noise(n.pos(), 1.1, 4), (.26, .045, .012), (.46, .19, .018))
    else:
        fac = n.math('MULTIPLY', g, .85)
        tgt = n.mix(1., src, (2.4, 1.1, .32), 'MULTIPLY')
    out = n.mix(fac, src, tgt)
    nt.links.new(out, bs.inputs['Base Color'])


for nm_, md_ in (('d_arazi', 'ground'), ('d_cim', 'grass'), ('d_igne', 'leaf')):
    m_ = bpy.data.materials.get(nm_)
    if m_:
        guzle(m_, md_)
# çelik daha parlak: kılıç ve miğferlerde net yansıma; kalkan boyasına cila
for x in bpy.data.materials['a_steel'].node_tree.nodes:
    if x.type == 'MAP_RANGE' and abs(x.inputs[3].default_value - .20) < 1e-4:
        x.inputs[3].default_value, x.inputs[4].default_value = .08, .30
for x in bpy.data.materials['a_shield'].node_tree.nodes:
    if x.type == 'BSDF_PRINCIPLED':
        x.inputs['Coat Weight'].default_value, x.inputs['Coat Roughness'].default_value = .35, .18
for x in bpy.data.materials['a_mail'].node_tree.nodes:
    if x.type == 'BSDF_PRINCIPLED' and not x.inputs['Roughness'].links:
        x.inputs['Roughness'].default_value = .30


def guard_flag(g, hd, yaw):
    Rh, Th = hd
    z = Rh[:, 1]
    a = WA - yaw
    x = np.array((math.cos(a), math.sin(a), 0.))
    x = x - z * (x @ z)
    x /= np.linalg.norm(x)
    M = np.eye(4)
    M[:3, 0], M[:3, 1], M[:3, 2], M[:3, 3] = x, np.cross(z, x), z, Th + z * 2.66
    g['fl'].matrix_local = Matrix(M.tolist())


def fx4(t, tc, k, C, R, U, F_):
    nm = F.SHOTS[F.shot_i(t)][0]
    air['Guz'].default_value = guz_of(t)
    # ---- karakol direği, sancak kumaşı
    pivot.rotation_euler = (direk_aci(t), 0, KA - math.pi / 2)
    kumas.scale = (acilim(t), 1, 1)
    kumas.data = SM[int(WSP[0] * 1.25 * SFN) % SFN]
    # ---- altın halka + ışık
    R_, g_ = halka_of(t)
    HALKA_R.default_value, HALKA_G.default_value = R_, g_
    halka.hide_render = g_ <= 0
    altin.data.energy = 5200 * g_ * (.55 + .45 * float(k['gece']))
    # ---- muhafızlar
    show = nm in ('orbit', 'dalis')
    for gd in GUARDS:
        o = gd['o']
        o.hide_render = not show
        if gd['fl'] is not None:
            gd['fl'].hide_render = not show
        if not show:
            continue
        clip, ph_, yaw = guard_pose(gd, t)
        P = A.CLIPS[clip](ph_, gd['kd'])
        V = A.skin(BODY[gd['kd']], P)
        gd['me'].vertices.foreach_set('co', V.astype(np.float32).ravel())
        gd['me'].update()
        o.data = gd['me']
        o.location, o.rotation_euler.z = gd['p'], yaw
        if gd['fl'] is not None:
            gd['fl'].data = FM[int((WSP[0] * 1.15 + gd['ph']) * FN) % FN]
            guard_flag(gd, A.hand(P), yaw)
    # ---- düşen sonbahar yaprakları (bullet time'da havada asılı)
    gw = guz_of(t)
    n = int(len(LEAF) * min(1, gw * 1.2)) if nm == 'orbit' else 0
    if n > 10:
        Bx = np.array((15., 15., 9.))
        s = LEAF[:n]
        drift = WIND * 1.3 + np.array((0, 0, -1.05))
        pw = s[:, :3] * 2 * Bx + drift * tc * (.7 + .6 * s[:, 3:4]) + np.stack([np.sin(tc * 1.7 + s[:, 4] * 40), np.cos(tc * 1.3 + s[:, 5] * 40), 0 * s[:, 0]], -1) * .5
        ctr = C + F_ * 9
        pw = ctr + (pw - ctr + Bx) % (2 * Bx) - Bx
        th = s[:, 3] * TAU + tc * (1.6 + 2.4 * s[:, 4])
        fi = s[:, 5] * TAU + tc * (1.1 + 1.8 * s[:, 6])
        sz = .032 + .03 * s[:, 6]
        X = np.stack([np.cos(th) * np.cos(fi), np.sin(th) * np.cos(fi), np.sin(fi)], -1) * sz[:, None]
        Y_ = np.stack([-np.sin(th), np.cos(th), .3 * np.sin(fi)], -1) * (sz * .62)[:, None]
        d = np.linalg.norm(pw - C, axis=1)
        ok = d > 1.6
        al = np.clip(gw * 1.6, 0, 1) * np.ones(n)
        Q_leaf.write(pw[ok], X[ok], Y_[ok], s[ok, 2], np.c_[al[ok], 0 * al[ok], 0 * al[ok]])
    else:
        Q_leaf.write(np.zeros((0, 3)), 0, 0, np.zeros(0), np.zeros((0, 3)))
    # ---- şifa zerreleri: halkanın içinde yükselen altın kıvılcımlar
    if g_ > 0 and np.linalg.norm(KP - C) < 260:
        m = MOTE
        rad = np.sqrt(m[:, 0]) * R_ * RMAX * .75
        an = m[:, 1] * TAU + tc * .12
        hgt = (m[:, 2] * 8 + tc * (.45 + .5 * m[:, 3])) % 8
        pm = np.c_[KXY[0] + np.cos(an) * rad, KXY[1] + np.sin(an) * rad, 0 * rad]
        pm[:, 2] = H(pm[:, 0], pm[:, 1]) + .2 + hgt
        dd = np.linalg.norm(pm - C, axis=1)
        s_ = np.maximum(.035, dd * .0016) * (.6 + .8 * m[:, 3])
        al = np.clip(g_, 0, 1.2) * np.sin(np.pi * hgt / 8) ** .7 * (.5 + .5 * np.sin(tc * 5 + m[:, 0] * 30))
        Q_mote.write(pm, R * s_[:, None], U * s_[:, None], m[:, 3], np.c_[al, 0 * al, 0 * al])
    else:
        Q_mote.write(np.zeros((0, 3)), 0, 0, np.zeros(0), np.zeros((0, 3)))
    # ---- dalışın bulut katmanı
    if nm == 'dalis' and t < 2.6:
        out = KXY / np.linalg.norm(KXY)
        base = KXY + out * -120
        P_ = np.c_[base[0] + CLOUD[:, 0], base[1] + CLOUD[:, 1], KZ + CLOUD[:, 2]]
        dd = np.linalg.norm(P_ - C, axis=1)
        m = ((P_ - C) @ F_ > -5) & (dd < 700)
        P_, sz, rn, dd = P_[m], CLOUD[m, 3], CLOUD[m, 4], dd[m]
        an = rn * TAU + t * .05
        X = R * np.cos(an)[:, None] + U * np.sin(an)[:, None]
        Y_ = -R * np.sin(an)[:, None] + U * np.cos(an)[:, None]
        al = .50 * np.clip((dd - sz * .3) / (sz * .8), 0, 1) * (1 - ss(.30, .95, t))
        Q_cloud.write(P_, X * sz[:, None], Y_ * sz[:, None], rn, np.c_[al, 0 * al, tc + rn * 9])
    else:
        Q_cloud.write(np.zeros((0, 3)), 0, 0, np.zeros(0), np.zeros((0, 3)))
    # ---- adayı saran ay ışıklı sis halkası (geniş çekimlerde)
    if nm in ('dalis', 'final'):
        a0 = tc * .004
        ca_, sa_ = math.cos(a0), math.sin(a0)
        P_ = np.c_[SIS[:, 0] * ca_ - SIS[:, 1] * sa_, SIS[:, 0] * sa_ + SIS[:, 1] * ca_, SIS[:, 2]]
        dd = np.linalg.norm(P_ - C, axis=1)
        m = ((P_ - C) @ F_ > 0) & (dd < 1100) & (dd > 20)
        P_, sz, rn, dd = P_[m], SIS[m, 3], SIS[m, 4], dd[m]
        an = rn * TAU
        X = R * np.cos(an)[:, None] + U * np.sin(an)[:, None]
        Y_ = -R * np.sin(an)[:, None] + U * np.cos(an)[:, None]
        al = .30 * np.clip((dd - sz) / (sz * 1.5), 0, 1)
        Q_sis.write(P_, X * sz[:, None], Y_ * sz[:, None], rn, np.c_[al, 0 * al, tc * .3 + rn * 9])
    else:
        Q_sis.write(np.zeros((0, 3)), 0, 0, np.zeros(0), np.zeros((0, 3)))

# ================================================================ ışık havuzu
NST, NDY = 72, 12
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
sel = {}


def pick(i):
    """Çekim boyunca sabit ışık seçimi: yoldaki en etkili ateşler (çekim içinde yanıp sönme olmaz)"""
    if i in sel:
        return sel[i]
    a, b, _ = SHOTS[i]
    keep = CUR[0]
    sc_, st_ = np.zeros(len(FP)), np.zeros(len(torchers))
    for t in np.linspace(a + .01, min(b, F.END) - .01, 9):
        CUR[0] = t
        p, q, _, ds = camera(t)
        fw = np.array(q @ Vector((0, 0, -1)))
        c = np.array(p) + fw * min(ds, 30) * .7
        d = np.linalg.norm(FP - c, axis=1)
        on = (FT[:, 0] <= S(t)) & (FT[:, 1] > S(t))
        sc_ = np.maximum(sc_, on * FS ** 2.2 / (d ** 2 + 60))
        pt = sim(S(t))[0][torchers]
        st_ = np.maximum(st_, .45 / (np.hypot(*(pt - c[:2]).T) ** 2 + 60 + (c[2] - BASE) ** 2))
    CUR[0] = keep
    al = np.r_[sc_, st_]
    o = np.argsort(-al)[:NST]
    sel[i] = o[al[o] > 0]
    return sel[i]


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
c.samples, c.adaptive_threshold, c.adaptive_min_samples = int(OPT.get('samples', 144)), float(OPT.get('esik', .015)), min(64, int(OPT.get('samples', 144)))
c.use_animated_seed = True
c.max_bounces, c.diffuse_bounces, c.glossy_bounces, c.transmission_bounces, c.transparent_max_bounces = 6, 3, 4, 2, 160
c.use_denoising, c.denoiser = True, 'OPENIMAGEDENOISE' if OPT.get('dn') == 'oidn' else 'OPTIX'
for k_, v_ in (('denoising_input_passes', 'RGB_ALBEDO_NORMAL'), ('denoising_prefilter', 'ACCURATE'), ('denoising_quality', 'HIGH')):
    try:
        setattr(c, k_, v_)
    except Exception as e_:
        print('denoise', k_, e_)
try:
    c.denoising_use_gpu = True
except Exception:
    pass
c.sample_clamp_direct, c.sample_clamp_indirect = 30., 4.
c.use_light_tree = True
c.caustics_reflective = c.caustics_refractive = False
r.resolution_x, r.resolution_y, r.resolution_percentage = F.W, F.H, int(OPT.get('scale', 100))
r.fps = F.FPS
r.use_motion_blur, r.motion_blur_shutter = 'noblur' not in OPT, float(OPT.get('shutter', .2))
r.use_persistent_data = 'persist' in OPT   # varsayılan kapalı: film.py'de açıkken bazı askerler siyah/mor oluyordu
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
    subframe(scene.frame_current_final / F.FPS)


def setup(fr):
    t = fr / F.FPS
    CUR[0] = t
    st = S(t)
    k = sky.set(t, air)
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
        cl, ph = np.where(cavm[:NU], CI['hidle'], CI['idle']), (PHG[:NU] + t / 3.6) % 1
        for kk, (a, b) in CHEER.items():
            if a <= t < b:
                m = (uking[:NU] == kk) & ~cavm[:NU] & ~archm[:NU]
                cl = np.where(m, CI['cheer'], cl)
                ph = np.where(m, (t / (2 * BEAT)) % 1, ph)
    gcl, gph = np.full(NP, CI['idle']), (PHG[NU:] + t / 3.4) % 1
    if st > Z.SAVAS - 1:
        gcl[:] = CI['shoot']
        gph = ((st - Z.SAVAS) / BAR + .5 + (PHG[NU:] - .5) * .08) % 1
    cl, ph = np.r_[cl, gcl], np.r_[ph, gph]
    dist = np.linalg.norm(allp + (0, 0, 1) - C, axis=1)
    vis = ((allp - C) @ F_ > -2)
    near = np.flatnonzero((dist < 24) & vis)
    near = near[np.argsort(dist[near])][:56]
    for i, key in hero_used:
        ustate[i] = None
    hero_used.clear()
    hs = set(near.tolist())
    # darbe alan: son 0.9 sn'deki darbelerin kurbanı (darbe noktasına en yakın yakın-plan asker) geriye sarsılır
    HR = {}
    hm = W['hits'][(W['hits'][:, 0] <= st) & (W['hits'][:, 0] > st - .9)]
    nu_ = near[near < NU]
    if len(hm) and len(nu_):
        dd_ = np.hypot(hm[:, None, 1] - pz[nu_, 0][None], hm[:, None, 2] - pz[nu_, 1][None])
        for j_ in range(len(hm)):
            q_ = int(np.argmin(dd_[j_]))
            if dd_[j_, q_] < 1.3:
                g_ = AN.stagger(st - hm[j_, 0])
                i_ = int(nu_[q_])
                if abs(g_) > abs(HR.get(i_, 0.)):
                    HR[i_] = g_
    cnt = {}
    hide = dist < np.where(cavm, 2.1, 1.05)
    for i in range(NU + NP):
        c_, kd = int(cl[i]), int(ukind[i])
        o = units[i]
        if i in hs:
            j = cnt[kd] = cnt.get(kd, -1) + 1
            b = BODY[KINDS[kd]]
            P_ = A.CLIPS[CLIP[c_]](float(ph[i]), KINDS[kd].replace('h_', ''))
            if i in HR and CLIP[c_] not in ('death', 'death2') and KINDS[kd][:2] != 'h_':
                P_ = AN.react(P_, HR[i])
            V = A.skin(b, P_)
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
    ws = (1.15 + .9 * float(k['yag'])) * F.rate(t)
    if WSP[0] is None or fr < WSP[1]:
        WSP[0] = sum((1.15 + .9 * float(DG.lerp_table(DG.ISIK, f / 30)['yag'])) * F.rate(f / 30) for f in range(fr)) / 30
    elif fr > WSP[1]:
        WSP[0] += ws * (fr - WSP[1]) / 30
    WSP[1] = fr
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
    tc = F.clock(t)
    fx(tc, st, k, C, R, U, F_, pz, y, cl, ph, t)
    fx4(t, tc, k, C, R, U, F_)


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


def fx(t, st, k, C, R, U, F_, pz, y, cl, ph, treal):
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
    # ---- bullet time alevli okları: iz dumanı + ışık
    nm_ = F.SHOTS[F.shot_i(treal)][0]
    OKP = None
    if nm_ == 'orbit' or treal >= F.DROP:
        bp, bv, bm, bst, bu = oklar(t if nm_ == 'orbit' else EIMP + 50)
        OKP = (bp, bv, bm, bst, bu)
        fm = bm & OKS['fire']
        if fm.any():
            for j in range(1, 9):           # arkada kalan kor ve duman izi
                pp_, vv_, mm_, _, uu_ = oklar(t - j * .022)
                mj = fm & mm_
                if mj.any():
                    tr_p.append(pp_[mj] + Zup * (j * .02))
                    tr_s.append(np.full(mj.sum(), .10 + .045 * j))
                    tr_a.append(np.full(mj.sum(), .55 * (1 - j / 9) ** 1.2))
                    tr_h.append(np.full(mj.sum(), np.clip(1.6 - j * .3, 0, 1.6)))
                    tr_r.append((np.flatnonzero(mj) * .618 + j * .13) % 1)
            dl_ = np.linalg.norm(bp[fm] - C, axis=1)
            for q_ in np.argsort(dl_)[:7]:
                ev.append((bp[fm][q_], 260.))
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
            if CLIP[c_] in ('death', 'death2'):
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
        Kf.append(np.c_[np.ones(mm.sum()), pw * np.full(mm.sum(), .55 + .45 * gece), t + rn[mm] * 20])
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
    if OKP is not None:
        bp, bv, bm, bst, bu = OKP
        stp = OKS['p1'][bst] - bv[bst] * .32          # saplanmış: yarısı toprakta
        pa = np.r_[pa, bp[bm], stp]
        va = np.r_[va, bv[bm], bv[bst]]
        fa = np.r_[fa, OKS['fire'][bm], np.zeros(bst.sum(), bool)]
        ua = np.r_[ua, bu[bm] * .999, np.ones(bst.sum())]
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
        pw = s[:, :3] * 2 * B + vel * t + np.stack([np.sin(t * 2.1 + s[:, 3] * 40), np.cos(t * 1.7 + s[:, 4] * 40), np.sin(t * 1.3 + s[:, 4] * 30) * .4], -1) * .30
        ctr = C + F_ * 11
        pw = ctr + (pw - ctr + B) % (2 * B) - B
        c0, c1 = camera(treal - .012)[0], camera(treal + .012)[0]
        vc = np.array(c1 - c0) / .024
        rv = vel * F.rate(treal) - vc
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
    idx = pick(shot_of(treal))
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
                    e, o.location, l.shadow_soft_size = 420., tpd[i] + (0, 0, .25), .12
            e *= fk * (.10 + .90 * gece)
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
def film_t(st):
    a, b = bar(21), bar(23)
    return st if st <= a else a + (st - a) / .5 if st <= a + (b - a) * .5 else st + BAR


def olaylar(path):
    import json
    ev_ = []
    keep = CUR[0]

    def add(tur, st, p, g):
        t = film_t(st)
        if not 0 <= t < Z.END:
            return
        CUR[0] = t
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
    CUR[0] = keep
    json.dump(dict(olay=ev_, kesme=[bar(s[0]) for s in SHOTS[1:]]), open(path, 'w'))
    print('olay', len(ev_), flush=True)


if 'olay' in OPT:
    olaylar(OPT['olay'])
# ================================================================ döngü
out = OPT['out']
os.makedirs(out, exist_ok=True)
if 'list' in OPT:
    frames = [int(x) for x in OPT['list'].split(',')]
else:
    a, b = (int(x) for x in OPT.get('frames', f'0-{F.FRAMES - 1}').split('-'))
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
