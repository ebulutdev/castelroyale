# WYVERN "Kurtarıcı" — 40 sn, 1080x1920, 60 fps, Cycles/OptiX.
#   blender -b -P film5.py -- --frames=0-2399 [--step=N] [--list=a,b] [--scale=100] [--samples=64] [--resume] [--out=KLASÖR]
import bpy, sys, os, math, time, shutil, ctypes
import numpy as np
D = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, D)
sys.path.insert(0, os.path.join(D, '..', 'krallik'))
ARG = dict((a[2:].split('=') + [''])[:2] for a in (sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []))
t_start = time.time()
bpy.ops.wm.read_factory_settings(use_empty=True)
import sahne as S, malzeme as ML, asker as A, doga as DG, anim4 as AN, sovalye as SV, ejder as E, zamanlama as Z, yakin as YK
from mathutils import Vector, Matrix, Quaternion
AN.install()
np.seterr(all='ignore')
SV.TMP = S.TMP
TAU, ss, crom, sn, FPS = 2 * math.pi, Z.ss, Z.crom, Z.sn, Z.FPS
coll, obj, H, gz, KC = S.coll, S.obj, S.H, S.gz, S.KC
v3 = lambda *a: np.array(a, float)
sc = bpy.context.scene
S.cycles(sc, int(ARG.get('samples', 64)), int(ARG.get('scale', 100)))
S.bloom(sc)
SHUT = .5
AIR = S.kur(sc)
m_as = ML.soldiers(S.IMG)
m_as[A.MI['cloth']], m_as[A.MI['linen']] = YK.kumas(S.IMG), YK.keten()
m_as[A.MI['steel']] = SV.celik('a_celik', None, 1.3, .74, isirik=.8, kabart=.20)
HR = lambda *k: (math.sin(sum(q * c for q, c in zip(k, (127.1, 311.7, 74.7, 53.3)))) * 43758.5453) % 1.


def hr(a, s=0.):
    """dizi → deterministik 0..1"""
    return np.mod(np.sin(np.asarray(a, float) * 127.1 + s * 311.7) * 43758.5453, 1.)


# ================================================================ asker ağları
KINDS = ['knight', 'arms', 'spear', 'archer', 'banner', 'torch']
CL = [c for c in ('idle', 'walk', 'run', 'attack', 'slash', 'block', 'cheer', 'shoot', 'death', 'death2') if c in A.CLIPS]
CI = {c: i for i, c in enumerate(CL)}
CYC = {'idle': 3.4, 'walk': 1.05, 'run': .66, 'attack': 1.25, 'slash': 1.15, 'block': 1.6, 'cheer': 1.5, 'shoot': 2.2, 'death': 1.1, 'death2': 1.1}
CYCA = np.array([CYC[c] for c in CL])
NP = 20
BODY = {k: A.human(k) for k in KINDS}
for b in BODY.values():
    b['V'] = np.nan_to_num(b['V'])
_pc, _mc = {}, {}
ZENGIN = {k: YK.zengin(k, BODY[k]) for k in KINDS}          # 11 m'den yakın askerler
print('zengin ağ', {k: len(v['V']) for k, v in ZENGIN.items()}, flush=True)


def pose(k, c, p):
    return A.CLIPS[CL[c]](p, KINDS[k])


def cmesh(k, c, p):
    key = (k, c, p)
    if key not in _mc:
        b = BODY[KINDS[k]]
        me = ML.to_mesh(f'a{k}_{c}_{p}', A.skin(b, pose(k, c, p / NP)), b['F'], b['M'], m_as, b['V'], b['UV'])
        _mc[key] = me
    return _mc[key]


NPOOL, NNEAR = 2400, 46
POOL = []
for i in range(NPOOL):
    o = bpy.data.objects.new('er', cmesh(0, 0, 0))
    coll('asker').objects.link(o)
    o.hide_render = True
    POOL.append(o)
NEARM = {}


def near_mesh(slot, k, P, zen=False):
    """yakın asker: kareye özel deri giydirme"""
    key = (slot, k, zen)
    b = (ZENGIN if zen else BODY)[KINDS[k]]
    v = A.skin(b, P).astype(np.float32)
    if key not in NEARM:
        NEARM[key] = ML.to_mesh(f'yakin{slot}_{k}_{int(zen)}', v, b['F'], b['M'], m_as, b['V'], b['UV'], sharp=58 if zen else 35)
    me = NEARM[key]
    me.vertices.foreach_set('co', v.ravel())
    me.update()
    return me


# ---- sancak kumaşları
FN = 16


def flagmesh(i):
    n, m = 22, 11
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
WA = math.atan2(-.4, .9)
BF = [(obj(FM[0], 'bayrak', p, WA + HR(i) * .3 - .15, h / 1.5, KC[k]), HR(i, 2)) for i, (p, h, k) in enumerate(S.FLAGS)]
SF = [obj(FM[0], 'bayrak', (0, 0, -50), WA, .82, KC[0]) for _ in range(70)]

# ================================================================ kahraman
HB = SV.kur()
HB['V'] = np.nan_to_num(HB['V'])
m_h = m_as + SV.malzemeler()
hv = A.skin(HB, A.CLIPS['idle'](0., 'knight')).astype(np.float32)
hme = ML.to_mesh('kahraman', hv, HB['F'], HB['M'], m_h, HB['V'], HB['UV'], sharp=0)
hero = obj(hme, 'kahraman', (0, 0, 0), 0., 1., KC[0])
C6 = np.array((0., -7.))
H11 = np.array((8.6, -1.6))
C7 = np.array((.4, -2.4))


def lerp_pose(P, Q, w):
    return P.mix(Q, w)


def hero_state(t):
    """(görünür, xy, yön, Pose)"""
    i, nm, a, b = Z.shot(t)
    cl = lambda c, p: A.CLIPS[c](p % 1., 'knight')
    idle = cl('idle', t / 3.4)
    hd = lambda P, x, z=0., tw=0.: (P.__setitem__('head', (x, tw, z)), P)[1]
    if nm == 'kusatma':
        return True, C6, -.5 + 1.1 * float(ss(a, b, t)), hd(idle.mix(cl('block', .25 + .05 * math.sin(t * 5)), .65), .02, .35 * math.sin((t - a) * 2.4))
    if nm == 'golge':
        return True, C6, .6, idle
    if nm == 'bakis':
        u = float(ss(21.95, 22.65, t))
        return True, C6, .12, hd(idle, -.10 + .56 * u, .10 - .25 * u + .02 * sn(t, .8, 3))
    if nm == 'omuz':
        u = float(ss(23.15, 23.5, t) * (1 - .55 * ss(23.9, 25.2, t)))
        return True, C6, .05, hd(idle, .12 + .50 * u, .06 + .22 * float(ss(24.5, 26.2, t)), .04 * sn(t, .6, 5))
    if nm == 'carpma':
        w = float(ss(27.60, 27.85, t) * (1 - ss(29.2, 30.0, t)))
        P = idle.mix(cl('block', .42), w)
        return True, C7, .06, hd(P, .10 - .42 * w, -.05 + .30 * w)
    if nm == 'kukreme':
        return True, H11, .42, hd(idle, .16 + .05 * sn(t, .7, 2), .05)
    if nm == 'taarruz':
        return True, np.array((.5, -13.2 + 5.2 * (t - a))), 0., cl('run', t / .66)
    return False, C6, 0., idle


# ================================================================ ordu sahnelemesi
class Kitle:
    def __init__(s, n):
        s.n = n
        s.kind = np.zeros(n, int)
        s.side = np.zeros(n, int)
        s.seed = np.arange(n) * 1.37 + .21


def tur(r, n, side):
    p = (.30, .16, .32, .13, .05, .04) if side == 0 else (.07, .36, .34, .08, .06, .09)
    return r.choice(6, n, p=p)


FLY = {}


def savrul(p, ang, t0, v, up, t, seed, z0):
    """fırlatılan asker: (xy, z, takla açısı, bitti mi)"""
    s = np.maximum(t - t0, 0)
    T = up / 4.9
    a = np.minimum(s, T)
    e = np.clip((s - T) / .5, 0, 1)
    r = v * a + v * .22 * (1 - (1 - e) ** 2)
    q = p + np.stack([np.cos(ang), np.sin(ang)], -1) * r[:, None]
    z = np.maximum(up * a - 4.9 * a * a, 0)
    tum = np.minimum(s / np.maximum(T, .01), 1) * TAU * np.round(.6 + hr(seed, 9) * 1.2)
    return q, z, tum, s > T


def ordu_ana():
    """ilk 17.6 sn: düşman akını, kalkan duvarı, geri çekiliş"""
    r = np.random.default_rng(11)
    cols = np.arange(-46, 46, 1.12)
    a = [(x + r.normal(0, .12), -4.4 - 1.25 * k + r.normal(0, .10), k) for k in range(5) for x in cols[::1 if k < 3 else 2]]
    e = [(x + r.normal(0, .25), k) for k in range(22) for x in cols]
    n1, n2 = len(a), len(e)
    K = Kitle(n1 + n2)
    K.side[n1:] = 1
    rank = np.r_[[q[2] for q in a], [q[1] for q in e]].astype(int)
    K.kind = np.r_[tur(r, n1, 0), tur(r, n2, 1)]
    f = (K.side == 0) & (rank == 0)
    K.kind[f] = r.choice([0, 1, 2], f.sum(), p=[.45, .2, .35])
    K.kind[(K.side == 0) & (rank >= 3)] = 3
    x = np.r_[[q[0] for q in a], [q[0] for q in e]]
    ys = np.r_[[q[1] for q in a], -2.9 + 1.28 * rank[n1:] + r.normal(0, .16, n2)]
    y0 = np.r_[ys[:n1], 36 + rank[n1:] * 3.6 + r.uniform(-1.7, 1.7, n2)]
    V = 4.55 * r.uniform(.965, 1.035, K.n)
    sd = K.seed

    def st(t):
        push = -4.2 * float(ss(7.9, 10.6, t)) - 1.5 * float(ss(14.6, 17.5, t))
        al = K.side == 0
        y = np.where(al, ys + push, np.maximum(y0 - V * t, ys + push))
        run = ~al & (y0 - V * t > ys + push + .05)
        kl = t - (y0 - ys) / V                                   # varıştan bu yana
        c = np.where(run, CI['run'], CI['idle'])
        fight = (t > 7.4)
        c = np.where(al & (rank == 0), np.where(fight & (hr(sd, np.floor(t / 1.2)) < .55), CI['attack'], CI['block']), c)
        c = np.where(al & (rank == 1), CI['block'], c)
        c = np.where(al & (rank >= 3), CI['shoot'], c)
        c = np.where(~al & ~run & (rank <= 1), np.where(hr(sd, 3) < .6, CI['attack'], CI['slash']), c)
        c = np.where(~al & ~run & (rank > 1), np.where(hr(sd, 4) < .4, CI['cheer'], CI['walk']), c)
        ph = np.mod(t / CYCA[c] + np.where(al & (rank >= 3), .12 * hr(sd, 5), hr(sd, 5)), 1.)
        ph = np.where(c == CI['block'], .30 + .12 * np.sin(t * 3 + sd), ph)
        yaw = np.where(al, 0., math.pi) + .16 * np.sin(sd * 3)
        xx = x + np.where(run, .25 * np.sin(y * .35 + sd * 5), .05 * np.sin(t * 2 + sd))
        dead = np.zeros(K.n, bool)
        # arada düşenler
        d = ~al & (rank < 7) & (hr(sd, 7) < .10)
        td = 3.4 + hr(sd, 8) * 6
        dd = d & (t > td)
        c = np.where(dd, np.where(hr(sd, 9) < .5, CI['death'], CI['death2']), c)
        ph = np.where(dd, np.clip((t - td) / 1.1, 0, .985), ph)
        y = np.where(dd, np.maximum(y0 - V * np.minimum(t, td + .3), ys + push), y)
        return dict(p=np.stack([xx, y], -1), z=np.zeros(K.n), yaw=yaw, tum=np.zeros(K.n), c=c, ph=ph, vis=np.ones(K.n, bool), run=run & ~dd)
    K.st = st
    return K


def ordu_cember():
    """kuşatma: 24 mavi kalkan, her yanda kızıl sel"""
    r = np.random.default_rng(12)
    P, sd_, rk = [], [], []
    for R_, n in ((3.75, 17),):
        for i in range(n):
            a = TAU * (i + .3 * (R_ > 3)) / n
            P.append((R_ * math.cos(a), R_ * math.sin(a)))
            sd_.append(0)
            rk.append(0)
    R_ = 5.5
    k = 0
    while R_ < 46:
        n = int(TAU * R_ / (1.25 + .010 * R_))
        for i in range(n):
            a = TAU * (i + r.uniform(-.25, .25)) / n + k * .7
            q = R_ + r.normal(0, .22)
            P.append((q * math.cos(a), q * math.sin(a)))
            sd_.append(1)
            rk.append(k)
        R_ += 1.45 + .012 * R_
        k += 1
    P = np.array(P)
    K = Kitle(len(P))
    K.side, rk = np.array(sd_), np.array(rk)
    K.kind = np.where(K.side == 0, r.choice([0, 1, 2], K.n, p=[.4, .2, .4]), tur(r, K.n, 1))
    ang = np.arctan2(P[:, 1], P[:, 0])
    rad = np.hypot(P[:, 0], P[:, 1])
    sd = K.seed

    def st(t):
        al = K.side == 0
        d = np.where(al, 0., -1.5 * float(ss(17.4, 20.2, t)) + 2.2 * float(ss(22.3, 23.4, t)) * np.exp(-(rad - 7) / 9))
        q = C6 + P * ((rad + d) / rad)[:, None]
        yaw = np.where(al, ang - math.pi / 2, ang + math.pi / 2) + .12 * np.sin(sd * 3)
        korku = t > 20.4 + hr(sd, 2) * .9
        c = np.where(al, CI['block'], np.where(korku, CI['idle'], np.where(rk < 2, np.where(hr(sd, 1) < .5, CI['attack'], CI['walk']), np.where(hr(sd, 1) < .35, CI['cheer'], CI['walk']))))
        ph = np.mod(t / CYCA[c] + hr(sd, 5), 1.)
        ph = np.where(c == CI['block'], .30 + .10 * np.sin(t * 3 + sd), ph)
        z0 = np.zeros(K.n)
        vis = ~((np.hypot(*(q - C6 - (0, 1.)).T) < 1.1))
        if 19.79 < t < 21.25:             # gölge planı: güney çayırı boş, gölge çimende okunur
            vis &= q[:, 1] > -20.5 + 2.5 * np.sin(q[:, 0] * .35)
        if t > 21.2:                      # yakın plan: kameranın önü boş
            f = (q - C6)
            vis &= ~((f[:, 1] > 0) & (np.abs(f[:, 0]) < 2.6) & (f[:, 1] < 5.5))
        return dict(p=q, z=z0, yaw=yaw, tum=z0, c=c, ph=ph, vis=vis, run=np.zeros(K.n, bool))
    K.st = st
    return K


def ordu_inis():
    """23.1 - 33 sn: düşman kuzeyde, müttefik hat kahramanın iki yanında; çarpma düşmanı savurur"""
    r = np.random.default_rng(13)
    P, side = [], []
    for x in np.arange(-30, 31, 1.3):
        for k in range(3):
            q = (x + r.normal(0, .2), -7.6 - 1.5 * k + r.normal(0, .15))
            if math.hypot(q[0] - C6[0], q[1] - C6[1]) < 1.7 or (abs(q[0] - .6) < 1.5 and q[1] < -7):
                continue
            P.append(q)
            side.append(0)
    m = 0
    while m < 900:
        q = (r.uniform(-48, 48), 3.5 + 62 * r.random() ** 1.15)
        P.append(q)
        side.append(1)
        m += 1
    P, side = np.array(P), np.array(side)
    e = np.flatnonzero(side == 1)                  # aralık koru
    for _ in range(14):
        from mathutils import kdtree
        kd = kdtree.KDTree(len(e))
        for i, j in enumerate(e):
            kd.insert((*P[j], 0), i)
        kd.balance()
        for i, j in enumerate(e):
            for co, ix, d in kd.find_n((*P[j], 0), 3)[1:]:
                if d < 1.25:
                    P[j] += (P[j] - P[e[ix]]) / max(d, .05) * (1.25 - d) * .3
    K = Kitle(len(P))
    K.side = side
    K.kind = np.where(side == 0, tur(r, K.n, 0), tur(r, K.n, 1))
    rel = P - Z.INIS
    R_ = np.hypot(rel[:, 0], rel[:, 1])
    ang = np.arctan2(rel[:, 1], rel[:, 0])
    sd = K.seed
    hit = (side == 1) & (R_ < 15.5)
    t0 = Z.IMP + np.maximum(R_ - 3, 0) / 34 + .02 * hr(sd, 1)
    v = (15.5 - .55 * R_) * (.7 + .6 * hr(sd, 2))
    up = (8.6 - .32 * R_) * (.65 + .6 * hr(sd, 3))
    ez = (R_ < 4.2)                                 # tam altındakiler görünmez olur

    def st(t):
        i, nm, a, b = Z.shot(t)
        al = side == 0
        kork = np.clip(t - 23.4 - hr(sd, 4) * 1.6, 0, None)
        back = np.where(al, 0, 1.6 * np.minimum(kork, 1.6))      # geri adım
        q = P + np.stack([0 * back, back], -1)
        kac = np.where((side == 1) & ~hit, np.clip(t - 28.2 - hr(sd, 5) * 1.4, 0, None), 0) * 4.4         # kaçış
        q = q + np.stack([np.cos(ang), np.sin(ang)], -1) * kac[:, None]
        run = kac > 0
        stepping = (~al) & (kork > 0) & (kork < 1.6)
        c = np.where(al, CI['idle'], np.where(run, CI['run'], np.where(stepping, CI['walk'], np.where(hr(sd, 6) < .5, CI['block'], CI['idle']))))
        w = (t > 27.6) & (t < 29.4)
        c = np.where(al & w, CI['block'], c)
        if t > 31.3:
            c = np.where(al & (hr(sd, 7) < .8), CI['cheer'], c)
        ph = np.mod(t / CYCA[c] * np.where(stepping, -1, 1) + hr(sd, 5), 1.)
        ph = np.where(c == CI['block'], .38 + .06 * np.sin(t * 3 + sd), ph)
        yaw = np.where(al, 0., np.where(run, ang - math.pi / 2, ang + math.pi / 2)) + .2 * np.sin(sd * 3)
        z, tum = np.zeros(K.n), np.zeros(K.n)
        vis = np.ones(K.n, bool)
        fl = hit & (t > t0)
        if fl.any():
            qq, zz, tt, down = savrul(q, ang, t0, v, up, t, sd, 0)
            q = np.where(fl[:, None], qq, q)
            z, tum = np.where(fl, zz, z), np.where(fl, tt, tum)
            c = np.where(fl, CI['death'], c)
            ph = np.where(fl, np.where(down, .985, np.clip((t - t0) * 1.6, .1, .8)), ph)
            yaw = np.where(fl, ang + math.pi / 2 + sd, yaw)
            vis &= ~(ez & fl)
            run = run & ~fl
        if nm == 'kukreme':
            vis &= np.hypot(*(q - H11).T) > 2.2
            f = q - (10.4, -4.2)                               # kahraman ile wyvern arası açık
            d = Z.INIS - (10.4, -4.2)
            d = d / np.linalg.norm(d)
            al_ = f @ d
            vis &= ~((al_ > -1) & (al_ < 14) & (np.abs(f @ (-d[1], d[0])) < 2.6) & (z < .2))
        if nm in ('inis',):
            f = q - (12.6, 5.2)
            d = Z.INIS + (-3, 6) - (12.6, 5.2)
            L_ = np.linalg.norm(d)
            d = d / L_
            al_ = f @ d
            vis &= ~((al_ > -1.5) & (al_ < 11) & (np.abs(f @ (-d[1], d[0])) < 1.6 + .20 * np.maximum(al_, 0)))
        if nm == 'carpma':
            vis &= np.hypot(*(q - C7 - (.4, .6)).T) > 2.6
        return dict(p=q, z=z, yaw=yaw, tum=tum, c=c, ph=ph, vis=vis, run=run)
    K.st = st
    return K


def ordu_taarruz():
    """33 - 40 sn: müttefik karşı hücum + bozgun"""
    r = np.random.default_rng(14)
    P, side = [], []
    for k in range(13):
        for x in np.arange(-34, 35, 1.5):
            P.append((x + r.normal(0, .35), -14.6 - 1.65 * k + r.normal(0, .35)))
            side.append(0)
    n1 = len(P)
    m = 0
    while m < 620:
        q = np.array((r.uniform(-52, 52), r.uniform(2, 78)))
        if np.hypot(*(q - Z.INIS)) > 8.5:
            P.append(q)
            side.append(1)
            m += 1
    P, side = np.array(P), np.array(side)
    K = Kitle(len(P))
    K.side = side
    K.kind = np.where(side == 0, r.choice(6, K.n, p=(.30, .16, .42, 0, .08, .04)), tur(r, K.n, 1))
    sd = K.seed
    al = side == 0
    V = 5.2 * r.uniform(.93, 1.08, K.n)
    rel = P - Z.INIS
    R0, ang = np.hypot(*rel.T), np.arctan2(rel[:, 1], rel[:, 0])
    swp = [(34.754, .35, 2.7), (35.724, 2.2, -2.5)]

    def st(t):
        s = t - 32.99
        # müttefik: wyvern'in iki yanından akar
        y = P[:, 1] + V * s
        x = P[:, 0] * (1 + .10 * np.clip(y + 8, 0, 30) / 30)
        near = np.exp(-((y - 15) / 9.) ** 2)
        x = np.where(al, x + np.sign(x - 2 + 1e-3) * near * np.clip(8.6 - np.abs(x - 2), 0, None), P[:, 0])
        stop = 20 + 34 * hr(sd, 3)                                  # dövüş yeri
        yy = np.minimum(y, stop)
        # düşman: dağılmış, dışa çekiliyor
        kac = 2.0 * np.clip(s - hr(sd, 4) * 2.2, 0, None) * np.where(hr(sd, 6) < .55, 1, 0)
        ex, ey = P[:, 0] + np.cos(ang) * kac * 1.6, P[:, 1] + np.sin(ang) * kac * 1.6
        q = np.stack([np.where(al, x, ex), np.where(al, yy, ey)], -1)
        run = np.where(al, y < stop, kac > 0)
        c = np.where(run, CI['run'], np.where(hr(sd, 1) < .55, CI['attack'], CI['slash']))
        c = np.where(~al & ~run & (hr(sd, 8) < .3), CI['block'], c)
        ph = np.mod(t / CYCA[c] + hr(sd, 5), 1.)
        yaw = np.where(al, .10 * np.sin(sd * 3), np.where(run, ang - math.pi / 2, math.pi)) + .1 * np.sin(sd * 5)
        yaw = np.where(~run & ~al, math.pi + .8 * np.sin(sd), yaw)
        z, tum = np.zeros(K.n), np.zeros(K.n)
        for tq, a0, da in swp:                                         # kuyruk savuruşu
            rl = q - Z.INIS
            rr, aa = np.hypot(*rl.T), np.arctan2(rl[:, 1], rl[:, 0])
            h = ~al & (rr < 14.) & (hr(sd, 11) < .9)
            t1 = tq + .10 + .22 * hr(sd, 12)
            fl = h & (t > t1)
            if fl.any():
                qq, zz, tt, down = savrul(q, aa, t1, 12. - .35 * rr, 7.5 * (.6 + .6 * hr(sd, 13)), t, sd, 0)
                q = np.where(fl[:, None], qq, q)
                z, tum = np.where(fl, zz, z), np.where(fl, tt, tum)
                c, ph = np.where(fl, CI['death'], c), np.where(fl, np.where(down, .985, np.clip((t - t1) * 1.6, .1, .8)), ph)
                run = run & ~fl
        sev = al & ~run & (t > 38.3 + .8 * hr(sd, 16)) & (hr(sd, 17) < .8)
        c = np.where(sev, CI['cheer'], c)
        ph = np.where(sev, np.mod(t / CYC['cheer'] + .25 * hr(sd, 5), 1.), ph)
        d = ~al & ~run & (z == 0) & (hr(sd, 14) < .5) & (t > 34.5 + 4 * hr(sd, 15)) & (c != CI['death'])
        ph = np.where(d, np.clip((t - 34.5 - 4 * hr(sd, 15)) / 1.1, 0, .985), ph)
        c = np.where(d, CI['death2'], c)
        vis = np.ones(K.n, bool)
        if t < 34.226:
            vis &= ~(np.hypot(q[:, 0] - .5, q[:, 1] - (-13.2 + 5.2 * s)) < 1.35)
            vis &= al
        return dict(p=q, z=z, yaw=yaw, tum=tum, c=c, ph=ph, vis=vis, run=run)
    K.st = st
    return K


def ordu_burc():
    """burç ve sur nöbetçileri (okçu)"""
    N_ = len(S.POSTS)
    K = Kitle(N_)
    K.kind[:] = 3
    P = np.array([p for p, a, k in S.POSTS])
    yw = np.array([a for p, a, k in S.POSTS])
    sd = K.seed

    def st(t):
        on = (t < 17.7) & (P[:, 1] > -75)
        c = np.where(on, CI['shoot'], np.where(t > 31.5, CI['cheer'], CI['idle']))
        c = np.full(N_, 0) + c
        ph = np.where(on, np.mod((t - .95) / CYC['shoot'] + .10 * hr(sd, 2), 1.), np.mod(t / CYCA[c] + hr(sd, 2), 1.))
        z = np.zeros(N_)
        return dict(p=P[:, :2], zabs=P[:, 2], z=z, yaw=yw, tum=z, c=c, ph=ph, vis=np.ones(N_, bool), run=np.zeros(N_, bool))
    K.st = st
    return K


O_ANA, O_CEM, O_INI, O_TAA, O_BUR = ordu_ana(), ordu_cember(), ordu_inis(), ordu_taarruz(), ordu_burc()
KITLE = {'makro': O_ANA, 'okkam': O_ANA, 'hucum': O_ANA, 'kalkan': O_ANA, 'kule': O_ANA, 'fpv': O_ANA, 'kusatma': O_CEM, 'golge': O_CEM, 'bakis': O_CEM, 'omuz': O_INI, 'inis': O_INI, 'carpma': O_INI,
         'kukreme': O_INI, 'taarruz': O_TAA, 'yorunge': O_TAA, 'final': O_TAA}
print('ordu', {k: v.n for k, v in KITLE.items()}, 'burç', O_BUR.n, round(time.time() - t_start), 'sn', flush=True)

# ================================================================ wyvern
W = E.yukle(S.TMP, coll('wyvern'))
ZL = gz(Z.INIS)
SH = S.SUN / S.SUN[2]


def leg_ik(P, s, foot, meta=-1.05):
    """ayağı dünyadaki noktaya bas: kalça-diz-bilek düzlem içi çözüm"""
    J, BI = W.J, W.BI
    q = 1 if s == 'R' else -1
    Rl = P.R @ E.eul(P.legen)
    tl = np.asarray(P.p) + P.R @ (J[BI['legen']] - J[BI['govde']])
    hip = tl + Rl @ (J[BI['uyluk' + s]] - J[BI['legen']])
    f = Rl.T @ (np.asarray(foot) - hip)
    pit = math.asin(np.clip(Rl[2, 1], -1, 1))
    u = [J[BI[b + s]] - J[BI[a + s]] for a, b in (('uyluk', 'baldir'), ('baldir', 'tarak'), ('tarak', 'parmak'))]
    l = [math.hypot(x[1], x[2]) for x in u]
    an = [math.atan2(x[2], x[1]) for x in u]
    th3 = meta - pit
    Ay, Az = f[1] - l[2] * math.cos(th3), f[2] + .16 - l[2] * math.sin(th3)
    dd = min(max(math.hypot(Ay, Az), abs(l[0] - l[1]) + .05), l[0] + l[1] - .02)
    ph = math.atan2(Az, Ay)
    al = math.acos(np.clip((l[0] ** 2 + dd ** 2 - l[1] ** 2) / (2 * l[0] * dd), -1, 1))
    t1 = ph + al
    ky, kz = l[0] * math.cos(t1), l[0] * math.sin(t1)
    t2 = math.atan2(math.sin(ph) * dd - kz, math.cos(ph) * dd - ky)
    c1, c2, c3 = t1 - an[0], t2 - an[1], th3 - an[2]
    wr = lambda a: (a + math.pi) % TAU - math.pi
    return (wr(c1), wr(c2 - c1), wr(c3 - c2), wr(-pit - c3), .10)


def path(t, K=None):
    """uçuş konumu: üç komşu anın ortalamasıyla yumuşatılmış"""
    K = K or Z.UCUS
    return sum(crom(K, t + d) * w for d, w in ((-.09, .25), (0, .5), (.09, .25))) if t < 27.2 else crom(K, t)


def frame_from(fwd, roll):
    y = fwd / np.linalg.norm(fwd)
    x = np.cross(y, (0, 0, 1.))
    x /= np.linalg.norm(x)
    z_ = np.cross(x, y)
    c, s = math.cos(roll), math.sin(roll)
    return np.stack([x * c - z_ * s, y, z_ * c + x * s], 1)


def wy_pose(t):
    """→ (görünür, Pose)"""
    P = E.Pose()
    r = Z.kukre(t)
    fp = float(np.interp(t, [a for a, _ in Z.VUR], [b for _, b in Z.VUR]))
    tuck = (-1.05, -.50, .55, .55, .05)
    P.kuyruk[:, 1] = [.055 * math.sin(t * 3.1 - i * .55) for i in range(10)]
    P.kuyruk[:, 0] = [.035 * math.sin(t * 2.7 - i * .5) + .01 for i in range(10)]
    if t < 23.104:
        if t < 19.70:
            return False, P
        if t < 21.252:
            g, d, v = np.array((.5, -50.)), v3(0, 1., 0), 38.
            P.sc = 1.85                    # gölge iri okunsun
            u = t - 19.85
        else:
            g, d, v = C6 + (0., 1.), v3(.42, -.90, 0), 27.
            u = t - 22.52
        h = 30. if t < 21.252 else 58.
        P.p = v3(*(g + d[:2] * v * u), 0) + SH * h
        P.R = frame_from(d, .10 * math.sin(t * 2))
        P.wR = P.wL = E.GLIDE.mix(E.flap(fp % 1, .55), .18 if t < 21.252 else 1.)
        P.leg = {s: tuck for s in 'RL'}
        return True, P
    if t < Z.IMP:
        K_ = Z.UCUS_OMUZ if t < 26.633 else Z.UCUS
        p, a, b = path(t, K_), path(t - .05, K_), path(t + .05, K_)
        vel = (b - a) / .10
        yr = lambda q: (lambda w: math.atan2(w[1], w[0]))(path(q + .06, K_) - path(q - .06, K_))
        dy = (yr(min(t + .10, 27.1)) - yr(min(t - .10, 26.9)) + math.pi) % TAU - math.pi
        roll = -np.clip(dy / .20 * .55, -1.15, 1.15) * float(1 - ss(26.55, 27.0, t))
        br = float(ss(26.45, 26.95, t)) * (t > 26.633)                              # fren: gövde dikilir
        fw = vel / np.linalg.norm(vel)
        fw = fw * (1, 1, .55)
        L = v3(-math.sin(Z.YAW_L), math.cos(Z.YAW_L), 0)
        fw = fw * (1 - br) + (L * .80 + v3(0, 0, .62)) * br
        if t > 27.12:
            k = float(ss(27.12, Z.IMP, t))
            fw = fw * (1 - k) + (L + v3(0, 0, .10)) * k
        P.p, P.R = p + v3(0, 0, ZL), frame_from(fw, roll)
        fl = E.flap(fp % 1, .95)
        P.wR = P.wL = fl.mix(E.FREN, float(ss(26.40, 26.75, t)) * (.72 + .28 * math.cos(TAU * fp)))
        k = float(ss(26.35, 26.95, t))
        reach = (.55, -.55, .10, -.55, .16)
        P.leg = {s: tuple(np.array(tuck) * (1 - k) + np.array(reach) * k) for s in 'RL'}
        P.boyun[:, 0] = np.array((.02, .02, 0, -.03, -.05)) * (1 - k) + np.array((-.10, -.12, -.14, -.12, -.10)) * k
        look = .30 * float(ss(25.2, 25.7, t) * (1 - ss(26.2, 26.6, t)))
        P.boyun[:, 1] = look * .35 * (1 if t < 26.633 else -1)
        P.kafa = (-.10 - .35 * k + .10 * r, 0, 0)
        P.cene = .05 + r * .95 + .5 * k * float(ss(26.7, 27.0, t))
        P.kuyruk[:, 0] += -.05 * k
        P.kuyruk[:, 1] += np.linspace(.02, .07, 10) * np.clip(-dy * 2.2, -1, 1)
        return True, P
    # ---- yerde
    s = t - Z.IMP
    cr = -.95 * math.exp(-s * 4.2) * math.cos(s * 6.5) if s < 1.6 else 0.          # çömelme + yaylanma
    fin = float(ss(37.0, 37.75, t))
    nef = .05 * math.sin(t * 2.1)
    sag = .55 * float(ss(34.45, 34.75, t) * (1 - ss(35.0, 35.4, t))) - .55 * float(ss(35.4, 35.72, t) * (1 - ss(36.0, 36.5, t)))        # kuyruk savuruş yönü
    rise = .30 * r * float(t < 34)
    P.p = v3(*Z.INIS, ZL + 2.72 + cr + nef + rise * .5 + .42 * fin)
    don = .25 * float(ss(33.2, 34.2, t)) + 1.02 * float(ss(36.7, 38.6, t))
    yaw = Z.YAW_L + .30 * sag + don
    pitch = .10 + .16 * rise * 2 + (.30 + .30 * float(ss(37.9, 39.6, t))) * fin - .32 * math.exp(-s * 5) + .02 * math.sin(t * 2.1 + 1)
    P.R = E.Rz(yaw) @ E.Rx(pitch) @ E.Ry(.05 * math.sin(t * .9) + .16 * sag)
    foot = lambda q, a: v3(*Z.INIS, 0) + E.Rz(a) @ v3(q * 1.12, -.95, 0)
    a0 = Z.YAW_L + don
    for k, q in (('R', 1), ('L', -1)):
        F_ = foot(q, a0)
        P.leg[k] = leg_ik(P, k, (F_[0], F_[1], gz(F_) + .10))
    # kanatlar: çarpma → mahmuzlar yerde; kükreme → kabarır; final → göğe açık
    DK = E.DIKILI
    w = E.FREN.mix(DK, float(ss(-.05, .20, s)))
    kb = .42 * r * float(t < 34) + .30 * float(ss(33.9, 34.5, t) * (1 - fin))
    w = w.mix(E.KUBBE, kb)
    if fin > 0:
        f_ = E.KUBBE.mix(E.GLIDE, .12).mix(E.flap((t - 37.4) / 1.55 % 1, .8), .22)
        w = w.mix(f_, fin)
    w.curl += .03 * math.sin(t * 2.6)
    w.bil += .10 * math.sin(t * 2.1)
    P.wR = P.wL = w
    if abs(sag) > .01:
        P.wR, P.wL = w.mix(E.KUBBE, max(sag, 0) * .5), w.mix(E.KUBBE, max(-sag, 0) * .5)
    ilk = math.exp(-s * 3)
    P.boyun[:, 0] = np.array((.13, .12, .04, -.12, -.20)) + r * np.array((.05, .02, -.02, .02, .03)) - ilk * .16 + fin * np.array((.06, .05, .03, .04, .04))
    bak = .35 * sn(t, .16, 4) * float(t < 33.5) + .5 * float(ss(28.4, 29.2, t) * (1 - ss(29.9, 30.6, t))) + .4 * sag
    if 30.2 < t < 33:
        bak = bak * .3 + .10
    P.boyun[:, 1] = bak * .28
    P.kafa = (-.38 + .26 * r + .10 * fin + .02 * r * math.sin(t * 61), .25 * bak, .10 * sn(t, .3, 7) + .03 * r * math.sin(t * 47))
    P.cene = .06 + r * 1.0 + .03 * math.sin(t * 2.1)
    P.kuyruk[:, 0] += np.linspace(.085, .015, 10) + .02
    P.kuyruk[:, 1] += np.linspace(.20, .06, 10) * (-2.0 * sag) + .06 * math.sin(t * 1.3)
    return True, P


# ================================================================ oklar
def okmesh(hd):
    m = A.Mesh()
    w = A.W1('root')
    n = 24 if hd else 6
    m.tube((0, -.78, 0), (0, 0, 0), .0045, .0045, 'wood', w, seg=n, n=8 if hd else 2)
    t = np.array([0, .04, .10, .30, .75, 1.0])
    o = np.zeros(6)
    hw = np.array([.0062, .0066, .0056, .0082, .0040, .0004])
    m.loft(np.stack([o, -.005 + .105 * t, o], -1), np.stack([hw, o, o], -1), np.stack([o, o, hw], -1), 'steel', w, seg=4 if not hd else 16, power=1.25 if hd else 2.)
    for i in range(3):
        a = TAU * i / 3 + .5
        c, s_ = math.cos(a), math.sin(a)
        P = np.array([[(c * .004, -.77, s_ * .004), (c * .020, -.765, s_ * .020)], [(c * .004, -.70, s_ * .004), (c * .018, -.71, s_ * .018)], [(c * .004, -.62, s_ * .004), (c * .006, -.63, s_ * .006)]])
        m.sheet(P, 'cloth', w)
    if hd:          # katran emdirilmiş bez sargı
        for i in range(9):
            q = -.020 - i * .0125
            m.tube((0, q, 0), (.0012 * math.sin(i * 2.1), q - .015, .0012 * math.cos(i * 2.1)), .0100 + .0018 * math.sin(i * 1.9), .0112 + .0016 * math.sin(i * 1.9 + 1), 'linen', w, seg=20, n=3)
    b = m.done()
    return ML.to_mesh('ok' + str(int(hd)), np.nan_to_num(b['V']), b['F'], b['M'], m_as, b['V'], b['UV'])


OK0, OK1 = okmesh(False), okmesh(True)
NOK = 260
OKP = [obj(OK0, 'ok', (0, 0, -60)) for _ in range(NOK)]
for o in OKP:
    o.rotation_mode = 'QUATERNION'
okH = obj(OK1, 'ok', (0, 0, -60))
okH.rotation_mode = 'QUATERNION'
r_ = np.random.default_rng(21)
SRC = np.array([p + v3(0, .5, 1.5) for p, a, k in S.POSTS if p[1] > -75])
VOL = []
for tv in (.61, 1.289, 2.456, 3.379, 8.719, 9.892, 10.861, 11.488, 12.045, 12.73, 13.23, 13.798, 14.321, 14.75, 15.192, 15.726, 16.225):
    n = 58
    i = r_.integers(0, len(SRC), n)
    fr = max(36 - 4.55 * tv, -3)
    tg = np.stack([SRC[i, 0] * .8 + r_.normal(0, 12, n), fr + 3 + 44 * r_.random(n) ** 1.3], -1)
    T = r_.uniform(1.55, 2.15, n)
    VOL.append((tv + r_.normal(0, .05, n), SRC[i], np.c_[tg, H(tg[:, 0], tg[:, 1])], T, r_.random(n) < .85))
VT0, VA, VB, VT, VFI = (np.concatenate(q) for q in zip(*VOL))


def oklar(t):
    """uçan oklar → konum, yön, alevli"""
    s = t - VT0
    m = (s > 0) & (s < VT)
    i = np.flatnonzero(m)[:NOK]
    s, T, a, b = s[i], VT[i], VA[i], VB[i]
    v = (b - a) / T[:, None]
    v[:, 2] += 4.9 * T
    p = a + v * s[:, None]
    p[:, 2] -= 4.9 * s * s
    v = v - np.stack([0 * s, 0 * s, 9.8 * s], -1)
    return i, p, v / np.linalg.norm(v, axis=1)[:, None], VFI[i]


# kahraman ok: makro planda gerili, ok kamerasında uçar
MAK = np.array((-3.2, -12.6))
AP, AYAW = v3(*MAK, gz(MAK) + 1.02), 0.


def sandik():
    g = S.Y.G(77)
    g.box((0, 0, .5), (.62, .62, .5), 'plank')
    for x in (-.60, .60):
        for z_ in (.08, .92):
            g.box((x, 0, z_), (.05, .66, .06), 'timber')
            g.box((0, x, z_), (.66, .05, .06), 'timber')
    return g.done()


obj(ML.build_mesh('sandik', sandik(), S.M_YP), 'yapi', v3(*MAK, gz(MAK)), .12, 1., KC[0])
OB = np.array((-6.5, 17.6))
O1 = v3(*OB, gz(OB) + 1.15)


def rota(P0, a):
    c, s = math.cos(a), math.sin(a)
    return np.array([[c, -s, 0], [s, c, 0], [0, 0, 1.]]) @ P0


def gergin(t):
    """okçunun gerili duruşu + elleri"""
    P = A.CLIPS['shoot'](SHP, 'archer')
    Rr, Tr = A.hand(P, 'R')
    Rl, Tl = A.hand(P, 'L')
    return P, AP + rota(Tr, AYAW), AP + rota(Tl, AYAW)


# en çok gerilmiş faz: eller arası en uzak
_q = [(np.linalg.norm(A.hand(A.CLIPS['shoot'](p, 'archer'), 'R')[1] - A.hand(A.CLIPS['shoot'](p, 'archer'), 'L')[1]), p) for p in np.linspace(.1, .6, 26)]
SHP = max(_q)[1]
_, HR_, HL_ = gergin(0.)
ODIR = (HL_ - HR_) / np.linalg.norm(HL_ - HR_)
O0 = HL_ + ODIR * .19 + v3(0, 0, .035)


def ok_yol(t):
    """ok kamerası hız rampası: fırlama hızlı, kalkan duvarı üstünde ağır çekim, sonra vuruş"""
    u = float(np.interp(t, [1.689, 1.90, 2.456, 3.036, 3.40, 3.733, 4.133], [0, .11, .30, .40, .53, .72, 1.0]))
    u += .012 * math.sin(max(t - 1.689, 0) * 2)
    u = min(max(u, 0), 1)
    d = O1 - O0
    h = 5.2
    p = O0 + d * u + v3(0, 0, 4 * h * u * (1 - u))
    v = d + v3(0, 0, 4 * h * (1 - 2 * u))
    return p, v / np.linalg.norm(v)


# ================================================================ kameralar
def look(p, q, roll=0.):
    d = Vector(np.asarray(q, float) - np.asarray(p, float))
    r = d.to_track_quat('-Z', 'Y')
    return r @ Quaternion((0, 0, 1), roll)


FPV = [(14.55, 30, -112, 47, 24, -84, 28), (14.95, 25, -93, 33, 18, -60, 11), (15.30, 19, -72, 16.0, 6, -40, 4), (15.65, 8, -46, 7.2, -7, -18, 2), (16.0, -5.5, -25, 4.2, -5, 2, 2.4), (16.35, -7, -10, 3.5, 2, 16, 2.6),
       (16.75, -1, 5, 4.1, 11, 30, 3.5), (17.2, 6, 14.5, 5.2, 4, 44, 3.2), (17.7, 6, 24, 7.0, -4, 60, 4.5)]


def camera(t):
    """→ konum, kuaterniyon, mm, odak, f"""
    i, nm, a, b = Z.shot(t)
    u = (t - a) / (b - a)
    e = float(ss(0, 1, u))
    hh = lambda k, f=.45: v3(sn(t, f, 1 + i), sn(t, f * 1.13, 2 + i), sn(t, f * .91, 3 + i)) * k         # el/drone salınımı
    sh = Z.shake(t)
    roll = .010 * sn(t, .4, 9 + i)
    fst = 2.8
    if nm == 'makro':
        side = np.cross(ODIR, (0, 0, 1.))
        side /= np.linalg.norm(side)
        tip = O0 + ODIR * .04
        p = tip - ODIR * (.43 - .10 * e) + side * (.125 - .02 * e) + v3(0, 0, .060 - .015 * e)
        q = tip + ODIR * .30 + side * .010 + v3(0, 0, -.020)
        fd = np.linalg.norm(tip - p)
        k = float(ss(.92, 1.50, t))
        fd = 1 / ((1 - k) / fd + k / 30.)              # diyoptride doğrusal: netlik yumuşak kayar
        return p + hh(.0025), look(p, q, roll), 30., float(fd), 4.5
    if nm == 'okkam':
        o, d = ok_yol(t)
        o2, d2 = ok_yol(max(t - .06, 1.689))
        k = float(ss(1.689, 2.2, t))
        dist = .80 + .45 * k - .25 * float(ss(3.5, 4.1, t))
        side = np.cross(d2, (0, 0, 1.))
        ang = .45 * math.sin((t - 1.689) * 1.9)
        p = o - d2 * dist + side * (.10 + .16 * math.sin((t - 1.689) * 1.6)) + v3(0, 0, .13 + .07 * k)
        q = o + d * 5. + v3(0, 0, -.5 * k)
        return p + hh(.012, .9), look(p, q, ang * .5), 21., dist * 1.0, 5.6
    if nm == 'hucum':
        fr = 36 - 4.55 * t
        p = v3(-7.5 + 6.5 * e, fr - 3.3 - .8 * u, 0)
        p[2] = gz(p) + .36 + .50 * e
        q = v3(-5.5 + 5.0 * e, fr + 9, gz((0, fr)) + 4.1)
        return p + hh(.05, .8) + sh * .07, look(p, q, .10 - .16 * e + roll), 23., 6.2, 4.
    if nm == 'kalkan':
        push = -4.2 * float(ss(7.9, 10.6, t))
        p = v3(-7. + 6.2 * u, -7.25 + push, 0)
        p[2] = gz(p) + 2.12
        q = v3(-3.4 + 5.2 * u, -1.0 + push, gz((0, -2)) + 1.35)
        return p + hh(.055, .9) + sh * .09, look(p, q, roll * 3), 25., 4.2, 3.2
    if nm == 'kule':
        c = v3(18, -33, gz((18, -33)) + 9.45)
        P_ = crom([(10.3, 1.25, -1.35, 2.15), (11.0, .75, -.45, 2.10), (11.6, -.35, .85, 2.10), (12.1, -.75, 3.4, 2.35), (12.8, -2.8, 9.5, 1.7), (13.7, -8., 17.5, -1.4), (14.7, -15., 25.5, -4.7)], t)
        Q_ = crom([(10.3, -1.2, 4.6, 1.25), (11.0, -1.5, 5.6, 1.1), (11.6, -2.4, 8.5, .6), (12.1, -3.6, 13, -.6), (12.8, -8, 22, -3.4), (13.7, -14, 34, -6.2), (14.7, -18, 46, -8.2)], t)
        return c + P_ + hh(.07, .4) + sh * .04, look(c + P_, c + Q_, -.12 * math.cos(math.pi * u)), 19., 3.4 + 26 * float(ss(11.5, 12.2, t)), 5.6
    if nm == 'fpv':
        k = crom(FPV, t)
        k2 = crom(FPV, t + .12)
        w = (k2[:2] - k[:2]) / .12
        w0 = (k[:2] - crom(FPV, t - .12)[:2]) / .12
        acc = (w - w0) @ np.array((w[1], -w[0])) / (np.linalg.norm(w) + 1)
        p = v3(k[0], k[1], k[2])
        g0 = gz((0, -20)) if k[1] > -60 else 0
        p[2] = max(p[2] + g0 * .5, gz(p) + 2.4)
        return p + hh(.05, 1.1) + sh * .06, look(p, k[3:6], float(np.clip(-acc * .016, -.55, .55))), 18., 18., 8.
    if nm == 'kusatma':
        an = math.radians(150 + 175 * float(ss(-.10, 1.12, u)))
        R_ = 3.1 - .75 * e
        p = v3(C6[0] + R_ * math.sin(an), C6[1] + R_ * math.cos(an), gz(C6) + 1.95 - .75 * e)
        q = v3(*C6, gz(C6) + 1.45 + .12 * e)
        return p + hh(.05, .7) + sh * .05, look(p, q, .10 * math.cos(math.pi * u)), 22., R_, 3.2
    if nm == 'golge':
        zz = gz(C6)
        p = v3(C6[0] + 7 - 6 * u, C6[1] + 19 - 5 * u, zz + 47 - 9 * e)
        q = v3(C6[0] + 1.5 - 1.5 * u, C6[1] - 9 + 5 * u, zz)
        return p + hh(.10, .3) + sh * .05, look(p, q, .16 - .22 * u), 23., 48., 8.
    if nm == 'bakis':
        z = gz(C6)
        p = v3(C6[0] - .20 - .08 * e, C6[1] + 1.02 - .16 * e, z + 1.16 - .08 * e)
        q = v3(C6[0] - .04, C6[1] + .02, z + 1.70 + .10 * e)
        return p + hh(.008, .6) + sh * .012, look(p, q, .06 - .10 * u), 27., float(np.linalg.norm(p - v3(C6[0], C6[1] + .1, z + 1.68))), 4.
    if nm == 'omuz':
        z = gz(C6)
        p = v3(C6[0] + .40, C6[1] - 1.12, z + 1.44)
        ok_, P = wy_pose(t - .10)
        d = P.p - p
        el = math.atan2(d[2], math.hypot(d[0], d[1]))
        el = float(np.clip(el, .16, .50)) if d[1] > 0 and t > 23.4 else .50          # 23.22'den önce wyvern sahnede değil: park noktasına bakma
        el = el * (1 - .22 * float(ss(24.3, 25.2, t))) - .02
        az = float(np.clip(math.atan2(d[0], d[1]), -.30, .25)) * .75 if d[1] > 1 and t > 23.4 else .1875
        az = .04 + (az - .04) * float(ss(23.2, 24.1, t))                             # takip açısı yumuşakça devreye girer
        dr = v3(math.sin(az) * math.cos(el), math.cos(az) * math.cos(el), math.sin(el))
        return p + hh(.018, .8) + sh * .035, look(p, p + dr, roll * 2 + .05 * float(ss(24.4, 25.8, t))), 19.5, 1.15 + 16 * float(ss(23.25, 23.6, t)), 7.
    if nm == 'inis':
        p = v3(12.6, 5.2, 0)
        p[2] = gz(p) + .42
        ok_, P = wy_pose(t)
        return p + hh(.03, 1.) + sh * .05, look(p, P.p * .82 + v3(*Z.INIS, ZL + 3.4) * .18 + v3(0, 0, .8), -.07 + roll), 19., 19., 5.6
    if nm == 'carpma':
        z = gz(C7)
        w = math.exp(-max(t - 27.80, 0) * 2.6) * float(ss(27.66, 27.84, t))         # şok dalgası kamerayı geri iter
        p = v3(C7[0] + .74, C7[1] - 1.45 - .55 * w, z + 1.34 + .10 * w)
        q = v3(2.2, 15, ZL + 4.0 - .4 * e)
        return p + hh(.022, .8) + sh * .06, look(p, q, roll * 2 + .05 * w), 23., 1.4 + 20 * float(1 - .75 * ss(27.8, 28.1, t) * (1 - ss(28.6, 29.2, t))), 6.3
    if nm == 'kukreme':
        z = gz(H11)
        f = v3(*(Z.INIS - H11), 0)
        f /= np.linalg.norm(f)
        sd_ = np.cross(f, (0, 0, 1.))
        p = v3(*H11, z + 1.28) - f * (1.75 - .40 * e) + sd_ * (.72 - .10 * e)
        ok_, P = wy_pose(t)
        hd = W.T['kafa'][1] if getattr(W, 'T', None) else P.p
        q = v3(*Z.INIS, ZL + 4.7) + v3(.9, -.5, 0)
        return p + hh(.02, .6) + sh * .035, look(p, q, roll * 2), 25. + 3 * e, 1.6 + 17 * float(ss(30.7, 31.2, t)), 6.3
    if nm == 'taarruz':
        y = -13.2 + 5.2 * (t - a)
        p = v3(1.5 - .8 * u, y + 2.45 + .4 * u, 0)
        p[2] = gz(p) + .46 + .25 * u
        q = v3(.2, y - 4, gz((0, y - 4)) + 3.0)
        return p + hh(.05, 1.) + sh * .06, look(p, q, -.09 + .14 * u), 22., 5.2, 4.
    if nm == 'yorunge':
        an = math.radians(172 - 128 * float(ss(-.10, 1.12, u)))
        R_ = 18.5 - 3.5 * math.sin(math.pi * u)
        p = v3(Z.INIS[0] + R_ * math.sin(an), Z.INIS[1] + R_ * math.cos(an), 0)
        p[2] = gz(p) + 2.2 + 5.4 * e
        q = v3(*Z.INIS, ZL + 4.2 - .6 * e)
        return p + hh(.07, .5) + sh * .10, look(p, q, .10 * math.cos(math.pi * u)), 20., R_, 5.6
    # final: vinç → kuşbakışı
    k = float(ss(-.02, 1.05, u)) ** .9
    an = math.radians(96 - 58 * k)
    hz, R_ = 5.5 + 13.5 * k, 16.0 + 4.0 * k
    p = v3(Z.INIS[0] + R_ * math.sin(an), Z.INIS[1] + R_ * math.cos(an), ZL + hz)
    q = v3(*Z.INIS, ZL + 4.2 - .8 * k) - v3(math.sin(an), math.cos(an), 0) * 2.5 * k
    return p + hh(.10, .35) + sh * .12, look(p, q, .10 * math.sin(math.pi * k)), 20. + 2.5 * k, float(np.linalg.norm(p - q)), 8.


cam = bpy.data.objects.new('kamera', bpy.data.cameras.new('kamera'))
sc.collection.objects.link(cam)
sc.camera = cam
cam.rotation_mode = 'QUATERNION'
cam.data.sensor_fit, cam.data.sensor_height, cam.data.clip_start, cam.data.clip_end = 'VERTICAL', 36, .02, 40000
cam.data.dof.use_dof = True
cam.data.dof.aperture_blades = 7

kl = bpy.data.lights.new('mangal', 'POINT')
kl.energy, kl.color, kl.shadow_soft_size = 0., (1., .82, .60), .8
klo = bpy.data.objects.new('mangal', kl)
klo.location = (18.3, -34.6, gz((18, -33)) + 9.45 + 2.9)
coll('isik').objects.link(klo)

dl = bpy.data.lights.new('dolgu', 'SUN')
dl.angle, dl.color, dl.energy = math.radians(70), (1., .93, .84), 0.
dlo = bpy.data.objects.new('dolgu', dl)
dlo.rotation_mode = 'QUATERNION'
coll('isik').objects.link(dlo)
DOLGU = dict(makro=.55, okkam=.35, hucum=1.35, kalkan=.45, kule=.35, fpv=.35, kusatma=.45, golge=.05, bakis=.45, omuz=.75, inis=.35, carpma=.7, kukreme=.6, taarruz=.25, yorunge=.8, final=.45)
POZ = dict(golge=.62, kule=.38, fpv=.36, final=.42, hucum=.36)

# ================================================================ çimen
MC = S.mat_cim()
rg = np.random.default_rng(31)
KARO, TILE = [], 2.6
for i in range(7):
    _a, _r = rg.uniform(0, TAU, 2300), np.abs(rg.normal(0, .95, 2300))
    q = np.stack([_r * np.cos(_a), _r * np.sin(_a)], -1) * 1.15 + rg.normal(0, .5, (2300, 2))
    k = S.cim_koku(rg, np.c_[q, np.zeros(len(q))])
    KARO.append(ML.to_mesh(f'cimkaro{i}', S.cim_v(k).reshape(-1, 3), S.cim_f(len(q)), np.zeros(len(q) * S.NS), [MC], None, S.cim_uv(k), sharp=0))
KOBJ, KPOS = [], []
for x in np.arange(-86, 86, 2.15):
    for y in np.arange(-58, 110, 2.15):
        px, py = x + rg.uniform(-1.3, 1.3), y + rg.uniform(-1.3, 1.3)
        if S.dirt(px, py) > .42:
            continue
        e_ = .8
        n_ = np.array((-(H(px + e_, py) - H(px - e_, py)) / (2 * e_), -(H(px, py + e_) - H(px, py - e_)) / (2 * e_), 1.))
        q = Vector(n_).to_track_quat('Z', 'Y') @ Quaternion((0, 0, 1), rg.uniform(0, 6.28))
        o = obj(KARO[rg.integers(7)], 'cimen', (px, py, gz((px, py))), 0., (1, 1, rg.uniform(.75, 1.15)))
        o.rotation_mode = 'QUATERNION'
        o.rotation_quaternion = q
        KOBJ.append(o)
        KPOS.append((px, py))
KPOS = np.array(KPOS)
# yakın plan canlı çimen: (merkez, yarıçap, adet)
DYN = {'hucum': [(-4, 8, 9.5, 80000)], 'kusatma': [(*C6, 6.5, 52000)], 'omuz': [(1.5, 2, 9., 60000)], 'inis': [(8.6, 10.2, 9., 85000)], 'carpma': [(1, 2, 9., 60000)], 'kukreme': [(6.6, 3.8, 7., 60000)], 'taarruz': [(.5, -9, 8., 60000)]}
CIM = {}
cim_ob = bpy.data.objects.new('cim_canli', bpy.data.meshes.new('bos'))
coll('cimen').objects.link(cim_ob)
cur_dyn = None


def cimen_kur(nm):
    """plan değişince canlı çimen kümesini ve karoları ayarla"""
    global cur_dyn
    if nm == cur_dyn:
        return
    cur_dyn = nm
    hide = np.zeros(len(KPOS), bool)
    if nm in DYN:
        if nm not in CIM:
            r = np.random.default_rng(77)
            ks = []
            for cx, cy, R_, n in DYN[nm]:
                a, q = r.uniform(0, TAU, n), R_ * np.sqrt(r.random(n))
                p = np.stack([cx + q * np.cos(a), cy + q * np.sin(a)], -1)
                p = p[S.dirt(p[:, 0], p[:, 1]) < r.uniform(.22, .62, len(p))]
                ks.append(S.cim_koku(r, np.c_[p, H(p[:, 0], p[:, 1])]))
            k = {q: np.concatenate([x[q] for x in ks]) for q in ks[0]}
            me = ML.to_mesh('cim_' + nm, S.cim_v(k).reshape(-1, 3), S.cim_f(len(k['p'])), np.zeros(len(k['p']) * S.NS), [MC], None, S.cim_uv(k), sharp=0)
            CIM[nm] = (me, k)
        cim_ob.data = CIM[nm][0]
        for cx, cy, R_, n in DYN[nm]:
            hide |= np.hypot(KPOS[:, 0] - cx, KPOS[:, 1] - cy) < R_ - .9
    cim_ob.hide_render = nm not in DYN
    for o, h in zip(KOBJ, hide):
        o.hide_render = bool(h)


def cimen(t, nm):
    cimen_kur(nm)
    if nm not in DYN:
        return
    me, k = CIM[nm]
    p, r = k['p'], k['r']
    g = np.sin(p[:, 0] * .55 - t * 3.0 + 1.2 * np.sin(p[:, 1] * .4)) * .5 + .5
    b = np.stack([.10 + .24 * g + .05 * np.sin(t * 9 + r * 40), -.05 - .10 * g + .05 * np.sin(t * 7.3 + r * 31)], -1)
    ok_, P = wy_pose(t)
    if ok_ and t > 23:
        rel = p[:, :2] - P.p[:2]
        R_ = np.hypot(*rel.T) + .3
        h = max(P.p[2] - ZL, 1.5)
        fp = float(np.interp(t, [a for a, _ in Z.VUR], [c for _, c in Z.VUR])) if t < Z.IMP else .5
        am = 2.6 * math.exp(-max(h - 4, 0) / 9.) * (.55 + .45 * math.sin(TAU * (fp - .05))) if t < Z.IMP else 0.
        b += rel / R_[:, None] * (am * np.exp(-((R_ - h * .55) / (5 + h * .5)) ** 2) * (.7 + .3 * np.sin(t * 38 + r * 30)))[:, None]
    if t >= Z.IMP:                      # şok dalgası çimeni yatırır
        s = t - Z.IMP
        rel = p[:, :2] - Z.INIS
        R_ = np.hypot(*rel.T) + .3
        cep = 3 + 27 * (1 - math.exp(-s * 1.9))
        a = np.where(R_ < cep, np.exp(-(cep - R_) / 9. - s * .55), 0) * 3.4
        b += rel / R_[:, None] * (a * (.75 + .25 * np.sin(t * 41 + r * 30)))[:, None]
    me.vertices.foreach_set('co', S.cim_v(k, b).astype(np.float32).ravel())
    me.update()


# ================================================================ parçacıklar
co = coll('efekt')
Q_toz = DG.Quads('q_toz', DG.mat_puff('p_toz', (.20, .145, .095), (.40, .30, .205)), co, True)
Q_dum = DG.Quads('q_duman', DG.mat_puff('p_duman', (.030, .028, .028), (.115, .108, .105), 1.), co, True)
Q_buh = DG.Quads('q_buhar', DG.mat_puff('p_buhar', (.65, .70, .78), (.85, .88, .92)), co)
Q_alev = DG.Quads('q_alev', DG.mat_flame(), co)
Q_kor = DG.Quads('q_kor', DG.mat_spark(), co)
YAN = [((-23, 44), 2.2), ((29, 63), 2.8), ((-46, 86), 3.), ((8, 108), 2.6), ((52, 38), 2.0), ((-60, 20), 2.2), ((38, -52), 1.8)]          # yanan enkazlar
YANP = [(v3(x, y, gz((x, y))), s) for (x, y), s in YAN]
PAT = [(5.149, (-14, 20)), (9.131, (6.5, 1.5)), (12.73, (8, 14)), (14.321, (-12, 9)), (16.225, (15.5, 20)), (17.264, (20, 40)), (17.955, (-19, 6)), (34.226, (20, 34)), (36.792, (-17, 33))]
PATP = [(t, v3(x, y, gz((x, y)))) for t, (x, y) in PAT]


def enkaz():
    g = S.Y.G(901)
    r = g.r
    for i in range(16):
        a, z = r.uniform(0, TAU), r.uniform(.2, 1.6)
        d = np.array((math.cos(a), math.sin(a)))
        g.beam((*(d * r.uniform(.2, .9)), z * .2), (*(d * r.uniform(1.2, 2.4)), z + r.uniform(-.2, 1.2)), r.uniform(.12, .26), 'timber')
    for i in range(7):
        g.box((r.uniform(-1.4, 1.4), r.uniform(-1.4, 1.4), .3), (r.uniform(.3, .8), .08, .3), 'plank', R=S.Y.rz(r.uniform(0, 3)))
    return g.done()


_e = ML.build_mesh('enkaz', enkaz(), S.M_YP)
for i, (p, s) in enumerate(YANP):
    obj(_e, 'yapi', p, i * 1.1, s * .55, KC[1])
for x, y, a in ((-30, 118, 3.0), (4, 126, 3.2), (36, 119, 3.3)):          # düşman mancınıkları
    S.yap('manci', S.Y.kusatma_mancinigi(), x, y, a, 1)
for i in range(16):
    x, y = -60 + i * 8 + HR(i) * 3, 140 + HR(i, 3) * 22
    S.yap('cadir', S.Y.cadir(1.2, i % 5 == 2), x, y, HR(i, 5) * 6, 1)


def bb(P, X, U, sx, sy=None, rot=None):
    """kameraya dönük dörtgen eksenleri"""
    sx = np.asarray(sx, float)
    sy = sx if sy is None else np.asarray(sy, float)
    c, s = (np.cos(rot), np.sin(rot)) if rot is not None else (np.ones(len(P)), np.zeros(len(P)))
    return (X * c[:, None] + U * s[:, None]) * sx[:, None], (U * c[:, None] - X * s[:, None]) * sy[:, None]


def periyodik(E_, t, per, life, seed):
    """E_ [n,3] kaynaklar: her per saniyede doğan parçacıklar → kaynak dizini, yaş, kimlik"""
    n = len(E_)
    k = int(math.ceil(life / per))
    b = np.floor(t / per)[..., None] - np.arange(k)
    ii = np.repeat(np.arange(n), k)
    off = hr(np.arange(n) * 3.3 + seed)[ii] * per
    bb_ = np.tile(np.floor(t / per) - np.arange(k), n)
    age = t - (bb_ * per + off)
    idn = bb_ * 7.13 + ii * 31.7 + seed
    m = (age > 0) & (age < life)
    return ii[m], age[m], idn[m]


KITLE_ST = {}


def parcacik(t, nm, cp, cq, st, idx):
    R_ = np.array(cq.to_matrix())
    X, U, F_ = R_[:, 0], R_[:, 1], -R_[:, 2]
    toz, dum, alv, kor, buh = [], [], [], [], []
    # ---- koşan ayaklar: toz
    r_ = np.flatnonzero(st['run'] & st['vis'])
    if len(r_):
        d = np.hypot(*(st['p'][r_] - cp[:2]).T)
        r_ = r_[np.argsort(d)[:260]]
        P = np.c_[st['p'][r_], H(st['p'][r_, 0], st['p'][r_, 1])]
        ii, ag, idn = periyodik(P, t, .30, 1.5, 1)
        yw = st['yaw'][r_][ii]
        vv = 4.6
        back = np.stack([np.sin(yw), -np.cos(yw)], -1) * (vv * ag)[:, None]
        p = P[ii].copy()
        p[:, :2] += back + (hr(np.stack([idn, idn + 5], -1)) - .5) * .5 + np.stack([.5 * ag, -.2 * ag], -1)
        s = .26 + 1.05 * ag ** .7
        p[:, 2] = H(p[:, 0], p[:, 1]) + .12 + .42 * ag + s * .3
        dc = np.linalg.norm(p - cp, axis=1)
        al = .52 * np.clip(ag / .12, 0, 1) * (1 - ag / 1.5) ** 1.3 * np.clip((dc - .9) / 2.2, 0, 1)
        toz.append((p, s, al, idn, ag))
    # ---- alanda genel ince toz perdesi
    if nm not in ('makro', 'okkam', 'bakis', 'golge', 'final'):
        n = 70
        k = np.arange(n) * 5.7
        y0 = -2.5 + (-4.2 if t > 10.6 else 0) if t < 17.6 else 24
        p = np.stack([(hr(k) - .5) * 90 + 1.2 * t % 9, y0 + (hr(k, 1) - .15) * 55 - .4 * t % 5, 0 * k], -1)
        p[:, 2] = H(p[:, 0], p[:, 1]) + 1.4
        dc = np.linalg.norm(p - cp, axis=1)
        toz.append((p, 3.2 + 2.4 * hr(k, 2), .10 * np.clip((dc - 5) / 8, 0, 1), k, 0 * k + t * .2))
    # ---- yanan enkaz + meşale/mangal ateşleri
    src = [(p + v3(0, 0, .5), s) for p, s in YANP] + [(p, s * .62) for p, s in S.FIRES]
    SP = np.array([p for p, _ in src])
    SS = np.array([s for _, s in src])
    dc = np.linalg.norm(SP - cp, axis=1)
    j = np.flatnonzero(((SP - cp) @ F_ > -2) & (dc < 210))
    for q in range(3):
        k = j * 7.7 + q * 3.1
        s = SS[j] * (.55 + .25 * hr(k)) * (1 if q else 1.2)
        p = SP[j] + np.stack([(hr(k, 1) - .5) * SS[j] * .7, (hr(k, 2) - .5) * SS[j] * .7, s * .85], -1)
        x, y = bb(p, np.broadcast_to(X, p.shape), np.broadcast_to(v3(0, 0, 1), p.shape), s * .62, s * 1.15)
        alv.append((p, x, y, hr(k, 3), np.stack([np.full(len(j), .95), np.full(len(j), .9), t * 1.15 + hr(k, 4) * 9], -1)))
    ii, ag, idn = periyodik(np.array([p for p, _ in YANP]), t, .42, 9.5, 3)
    if len(ii):
        s0 = np.array([s for _, s in YANP])[ii]
        p = np.array([p for p, _ in YANP])[ii] + np.stack([1.1 * ag + .05 * ag ** 2, -.4 * ag, 1.6 + 2.4 * ag - .05 * ag ** 2], -1) + (hr(np.stack([idn, idn + 3, idn + 8], -1)) - .5) * (.6 + .35 * ag)[:, None]
        dum.append((p, s0 * (.45 + .42 * ag ** .85), .62 * np.clip(ag / .5, 0, 1) * (1 - ag / 9.5) ** 1.2, idn, ag, .5 * np.exp(-ag * 3)))
    # ---- mancınık gülleleri: patlama
    for q, (tp, c) in enumerate(PATP):
        a = t - tp
        if -1.6 < a <= 0:               # gelen alevli gülle
            s_ = -a
            p = c[None] + np.array([(3, 27, 15.)]) * s_ + v3(0, 0, -4.9 * s_ * s_ * .8)
            for w in range(9):
                pp = p + np.array([(3, 27, 7.)]) * w * .022
                x, y = bb(pp, X[None], U[None], np.array([.95 - .07 * w]), np.array([1.1 - .07 * w]))
                alv.append((pp, x, y, np.array([HR(w, q)]), np.array([(.95, 1.3, t * 2 + w)])))
        if 0 < a < 3.6:
            n = 46
            k = np.arange(n) * 3.3 + q * 100
            th, el = hr(k) * TAU, .15 + 1.3 * hr(k, 1)
            sp = (5 + 9 * hr(k, 2)) * (1 - math.exp(-a * 3.2)) / 3.2 * 1.5
            p = c + np.stack([np.cos(th) * np.cos(el) * sp, np.sin(th) * np.cos(el) * sp, .3 + np.sin(el) * sp * 1.2 + .5 * a], -1)
            s = (.6 + .9 * hr(k, 3)) * (.6 + 1.6 * (1 - math.exp(-a * 2.4)))
            ht = np.clip(1.7 - a * 3.4, 0, 2) * (hr(k, 4) < .7)
            dum.append((p, s, .85 * max(0., 1 - a / 3.6) ** 1.4 * np.ones(n), k, a + 0 * k, ht))
            m = 90
            k = np.arange(m) * 2.1 + q * 77
            th, el, v = hr(k) * TAU, .3 + 1.2 * hr(k, 1), 7 + 15 * hr(k, 2)
            vel = np.stack([np.cos(th) * np.cos(el), np.sin(th) * np.cos(el), np.sin(el)], -1) * v[:, None]
            p = c + vel * a + v3(0, 0, -4.9 * a * a)
            vn = vel + v3(0, 0, -9.8 * a)
            kor.append((p, vn * .014, .016 + .012 * hr(k, 5), np.clip(1.5 - a * (1 + hr(k, 6)), 0, 1), k))
    # ---- alevli oklar
    if idx is not None and len(idx[0]):
        i, p, d, fi = idx
        i, p, d = i[fi], p[fi], d[fi]
        dc = np.linalg.norm(p - cp, axis=1)
        for q in range(3):
            pp = p - d * (.06 + .20 * q)
            L = .30 + .16 * q
            sd_ = np.cross(d, F_)
            sd_ /= np.linalg.norm(sd_, axis=1)[:, None] + 1e-6
            alv.append((pp - d * L * .6, sd_ * (.095 - .015 * q), -d * L, hr(i * 1.7, q), np.stack([np.full(len(i), .9 - .2 * q), np.full(len(i), 1.1), t * 2.2 + i * .37], -1)))
        for q in range(5):
            s_ = (q + hr(i, np.floor(t * 30) + q)) * .035
            kor.append((p - d * (26 * s_)[:, None] * .9 + (hr(np.stack([i, i + 3, i + 5], -1), q) - .5) * .16, d * .05, np.full(len(i), .008), .8 - .15 * q + 0 * s_, i + q))
    # ---- yakın dövüş kıvılcımları (vuruşlarda)
    if nm in ('kalkan', 'fpv', 'kusatma', 'yorunge'):
        for q, w in Z.BEATS[(Z.BEATS[:, 0] <= t) & (Z.BEATS[:, 0] > t - .45)]:
            a = t - q
            f = np.flatnonzero((st['c'] == CI['attack']) & st['vis'])
            if not len(f):
                continue
            f = f[np.argsort(np.hypot(*(st['p'][f] - cp[:2]).T))[:26]]
            f = f[hr(f, q) < .45]
            n = 22
            for jj in f:
                k = np.arange(n) * 1.9 + jj * 13 + q * 100
                yw = st['yaw'][jj]
                c = v3(st['p'][jj, 0] - math.sin(yw) * .65, st['p'][jj, 1] + math.cos(yw) * .65, gz(st['p'][jj]) + 1.35)
                th, el, v = hr(k) * TAU, 2.2 * hr(k, 1) - .8, 2 + 5 * hr(k, 2)
                vel = np.stack([np.cos(th) * np.cos(el), np.sin(th) * np.cos(el), np.sin(el)], -1) * v[:, None]
                kor.append((c + vel * a + v3(0, 0, -4.9 * a * a), (vel + v3(0, 0, -9.8 * a)) * .010, np.full(n, .0045), np.clip(1 - a / (.18 + .3 * hr(k, 3)), 0, 1), k))
    # ---- havada uçuşan korlar
    n = 130
    k = np.arange(n) * 4.9
    box = np.array((26., 26., 9.))
    c0 = cp + F_ * 9
    q = np.stack([hr(k) * box[0] + t * (1.2 + hr(k, 4)), hr(k, 1) * box[1] - t * .5, hr(k, 2) * box[2] + t * (.5 + .7 * hr(k, 3))], -1)
    p = c0 + np.mod(q - c0, box) - box / 2 + .25 * np.stack([np.sin(t * 2 + k), np.cos(t * 1.7 + k), np.sin(t * 2.3 + k)], -1)
    if nm not in ('bakis', 'golge', 'final', 'omuz'):
        kor.append((p, np.stack([np.sin(t * 3 + k), np.cos(t * 3 + k), .6 + 0 * k], -1) * .012, np.full(n, .008), .55 * (.5 + .5 * np.sin(t * 5 + k)), k))
    # ---- çarpma: halka toz öbekleri (hacmin önünde yumuşak kenar) + ıslak toprak
    a = t - Z.IMP
    if 0 < a < 3.2:
        n = 90
        k = np.arange(n) * 6.1
        th = hr(k) * TAU
        rr = 3 + (15 + 12 * hr(k, 1)) * (1 - math.exp(-a * 1.7))
        p = np.stack([Z.INIS[0] + np.cos(th) * rr, Z.INIS[1] + np.sin(th) * rr, 0 * k], -1)
        s = (.6 + .8 * hr(k, 2)) * (.7 + 1.9 * (1 - math.exp(-a * 1.3)))
        p[:, 2] = H(p[:, 0], p[:, 1]) + s * .55 + hr(k, 3) * 1.6 * (1 - math.exp(-a * 1.5))
        dc = np.linalg.norm(p - cp, axis=1)
        toz.append((p, s, .34 * max(0, 1 - a / 3.2) ** 1.3 * np.clip((dc - 1.4) / 2.5, 0, 1), k, a + 0 * k))
    # ---- kahramanın soluğu
    if nm in ('bakis', 'omuz', 'kukreme', 'carpma', 'kusatma') and hero_mouth is not None:
        for q in range(3):
            tb = math.floor(t / 1.6 - q) * 1.6 + .25
            for w in range(12):
                a_ = t - tb - w * .03
                if 0 < a_ < 1.1:
                    j_ = w + tb * 7
                    m0, mf = hero_mouth
                    p = m0 + mf * (.05 + .42 * (1 - math.exp(-a_ * 2.6))) + v3(HR(j_) - .5, HR(j_, 1) - .5, HR(j_, 2) - .4) * (.04 + .20 * a_) + v3(.05, 0, .10) * a_
                    buh.append((p[None], np.array([.025 + .11 * a_ ** .8]), np.array([.13 * min(a_ / .08, 1) * (1 - a_ / 1.1) ** 1.5]), np.array([j_]), np.array([a_])))
    # ---- yaz
    for Q, L in ((Q_toz, toz), (Q_buh, buh)):
        if L:
            p, s, al, k, ag = (np.concatenate(x) for x in zip(*L))
            m = (al > .004) & ((p - cp) @ F_ > .05)
            p, s, al, k, ag = p[m], s[m], al[m], k[m], ag[m]
            x, y = bb(p, np.broadcast_to(X, p.shape), np.broadcast_to(U, p.shape), s, s, hr(k, 6) * TAU + ag * .3)
            Q.write(p, x, y, hr(k, 7), np.stack([al, 0 * al, ag], -1))
        else:
            Q.write(np.zeros((0, 3)), None, None, None, None)
    if dum:
        p, s, al, k, ag, ht = (np.concatenate(x) for x in zip(*dum))
        m = (al > .004) & ((p - cp) @ F_ > .05)
        p, s, al, k, ag, ht = p[m], s[m], al[m], k[m], ag[m], ht[m]
        x, y = bb(p, np.broadcast_to(X, p.shape), np.broadcast_to(U, p.shape), s, s, hr(k, 6) * TAU + ag * .2)
        Q_dum.write(p, x, y, hr(k, 7), np.stack([al, ht, ag], -1))
    else:
        Q_dum.write(np.zeros((0, 3)), None, None, None, None)
    p, x, y, k, kk = (np.concatenate(q) for q in zip(*alv))
    Q_alev.write(p, x, y, k, kk)
    p, d, w, al, k = (np.concatenate(q) for q in zip(*kor)) if kor else (np.zeros((0, 3)),) * 5
    if len(p):
        m = al > .02
        p, d, w, al, k = p[m], d[m], w[m], al[m], k[m]
        sd_ = np.cross(d, F_)
        sd_ /= np.linalg.norm(sd_, axis=1)[:, None] + 1e-9
        Q_kor.write(p, sd_ * w[:, None], d, hr(k, 7), np.stack([al, hr(k, 8), al], -1))
    else:
        Q_kor.write(np.zeros((0, 3)), None, None, None, None)


# ---- çarpmada fırlayan taş ve toprak
NTAS = 300
rt = np.random.default_rng(51)
mcam = ML.N('d_camur')
_p = mcam.pos()
mcam.surf(mcam.mix(mcam.noise(_p, 9, 6, .7), (.060, .042, .028), (.165, .118, .076)), .9, 0., mcam.bump(mcam.noise(_p, 22, 5, .7), .9, .03), snow=0.)
KES = [DG.rockmesh(100 + i, mcam.m) for i in range(5)]
TAS = []
for i in range(NTAS):
    s = .035 + .20 * rt.random() ** 3.2
    o = obj(S.RKS[i % 9] if i % 3 == 0 else KES[i % 5], 'tas', (0, 0, -40), 0., (s * rt.uniform(.7, 1.3), s * rt.uniform(.7, 1.3), s * rt.uniform(.6, 1.1)))
    th, rr = rt.uniform(0, TAU), rt.uniform(.8, 4.2)
    v = rt.uniform(5, 17) * (1.15 - s)
    el = rt.uniform(.35, 1.25)
    TAS.append((o, v3(Z.INIS[0] + math.cos(th) * rr, Z.INIS[1] + math.sin(th) * rr, ZL), v3(math.cos(th) * math.cos(el), math.sin(th) * math.cos(el), math.sin(el)) * v, rt.normal(0, 7, 3), rt.uniform(0, .05), s))


def taslar(t):
    for o, c, v, w, dl, s in TAS:
        a = t - Z.IMP - dl
        if a < 0:
            o.hide_render = True
            continue
        o.hide_render = False
        T = 2 * v[2] / 9.8 * .5 + math.sqrt((v[2] / 9.8) ** 2)
        b = min(a, T)
        p = c + v * b - v3(0, 0, 4.9 * b * b)
        e = min(max(a - T, 0) / .7, 1)
        p[:2] += v[:2] * .20 * (1 - (1 - e) ** 2)
        p[2] = max(p[2], gz(p) + s * .25) + (.25 * abs(math.sin(math.pi * e)) * (1 - e) if a > T else 0)
        o.location = p
        q = b + .25 * (1 - (1 - e) ** 2)
        o.rotation_euler = w * q


# ---- krater: iniş yerinde çatlamış, kabarmış toprak öbekleri
KRT = []
for i in range(120):
    th, rr = rt.uniform(0, TAU), rt.normal(3.2, .9)
    x, y = Z.INIS[0] + math.cos(th) * rr, Z.INIS[1] + math.sin(th) * rr
    s = rt.uniform(.07, .26)
    o = obj(KES[i % 5], 'tas', (x, y, gz((x, y)) - s * .30), (rt.normal(0, .5), rt.normal(0, .5), rt.uniform(0, 6)), (s * 1.3, s, s * .7))
    o.hide_render = True
    KRT.append(o)

# ================================================================ hacimsel toz (toz.py)
VOLM = ML.N('v_toz')
_a = VOLM.attr('density', 'Fac')
_pp = VOLM.pos()
_nz = VOLM.noise(_pp, .55, 5, .62, .3)
_d = VOLM.math('MULTIPLY', _a, VOLM.rng(_nz, .28, .70, .30, 1.65))
_v = VOLM.n('ShaderNodeVolumePrincipled')
VOLM.set(_v.inputs['Density'], VOLM.math('MULTIPLY', _d, 1.15))
_v.inputs['Density Attribute'].default_value = ''
_v.inputs['Color'].default_value = (.60, .430, .275, 1)
_v.inputs['Absorption Color'].default_value = (.42, .29, .18, 1)
_v.inputs['Anisotropy'].default_value = .38
VOLM.set(_v.inputs['Emission Strength'], VOLM.math('MULTIPLY', _d, .055))
_v.inputs['Emission Color'].default_value = (.56, .42, .29, 1)
_o = VOLM.n('ShaderNodeOutputMaterial')
VOLM.t.links.new(_v.outputs[0], _o.inputs['Volume'])
toz_ob, toz_f = None, None


def hacim(f):
    """kareye ait yoğunluğu VDB'ye çevirip sahneye koy"""
    global toz_ob, toz_f
    src = os.path.join(S.TMP, 'toz', f'{f:04d}.npz')
    on = 26.55 * FPS <= f <= 37.3 * FPS and os.path.exists(src)
    if toz_ob is not None:
        v = toz_ob.data
        bpy.data.objects.remove(toz_ob)
        bpy.data.volumes.remove(v)
        toz_ob = None
        try:
            os.remove(toz_f)
        except OSError:
            pass
    if not on:
        return
    import openvdb as vdb
    d = np.load(src)['d'].astype(np.float32) / 255
    d = d * d * 6
    d[d < .012] = 0
    g = vdb.FloatGrid()
    g.copyFromArray(d)
    g.name, g.gridClass, g.saveFloatAsHalf = 'density', vdb.GridClass.FOG_VOLUME, True
    dx, (nx, ny, nz) = .27, d.shape
    T = vdb.createLinearTransform([[dx, 0, 0, 0], [0, dx, 0, 0], [0, 0, dx, 0], [Z.INIS[0] - nx * dx / 2, Z.INIS[1] - ny * dx / 2, ZL - .25, 1]])
    g.transform = T
    toz_f = os.path.join(S.TMP, f'anlik_{os.getpid()}_{f}.vdb')
    vdb.write(toz_f, grids=[g])
    v = bpy.data.volumes.new('toz')
    v.filepath = toz_f
    v.materials.append(VOLM.m)
    toz_ob = bpy.data.objects.new('toz', v)
    co.objects.link(toz_ob)


# ================================================================ kare kurulumu
S.fog_all()
CUR = dict(map=[], K=None)
hero_mouth = None


def st_z(s):
    return s['zabs'] if 'zabs' in s else H(s['p'][:, 0], s['p'][:, 1]) + s['z']


def yerlestir(t):
    """alt karelerde: konum/dönüş"""
    for K, mp in CUR['map']:
        s = K.st(t)
        z = st_z(s)
        for j, o in mp:
            a = s['tum'][j]
            if a:
                c = .9 * (1 - math.cos(a)) * (1 if s['z'][j] > .02 else 0)
                o.location = (s['p'][j, 0], s['p'][j, 1], z[j] + c * .6)
                o.rotation_euler = (a if s['z'][j] > .02 else 0, 0, s['yaw'][j])
            else:
                o.location = (s['p'][j, 0], s['p'][j, 1], z[j])
                o.rotation_euler = (0, 0, s['yaw'][j])
    vis, xy, yw, P = hero_state(t)
    hero.location = (xy[0], xy[1], gz(xy))
    hero.rotation_euler = (0, 0, yw)
    p, q, mm, fd, fs = camera(t)
    cam.location, cam.rotation_quaternion = p, q
    cam.data.lens = mm * (1 + Z.punch(t))
    cam.data.dof.focus_distance, cam.data.dof.aperture_fstop = max(fd, .05), fs
    # oklar
    i, op, od, fi = oklar(t)
    for j, o in enumerate(OKP):
        if j < len(i):
            o.location = op[j]
            o.rotation_quaternion = Vector(od[j]).to_track_quat('Y', 'Z')
        else:
            o.location = (0, 0, -60)
    nm = Z.shot(t)[1]
    if nm == 'makro':
        jit = v3(sn(t, 7, 1), 0, sn(t, 8, 2)) * .0006
        okH.location, okH.rotation_quaternion = O0 + jit, Vector(ODIR).to_track_quat('Y', 'Z')
    elif nm == 'okkam':
        a, d = ok_yol(t)
        okH.location, okH.rotation_quaternion = a, Vector(d).to_track_quat('Y', 'Z') @ Quaternion((0, 1, 0), t * 9)
    else:
        okH.location = (0, 0, -60)
    taslar(t)


def kur_kare(f):
    global hero_mouth
    t = f / FPS
    i, nm, a, b = Z.shot(t)
    cp, cq, mm, fd, fs = camera(t)
    cp = np.asarray(cp)
    M = np.array(cq.to_matrix())
    # ---- askerler: görüş alanı + yakındakiler
    CUR['map'] = []
    n = nn = nf = 0
    K = KITLE[nm]
    main = None
    nz = 0
    for K_ in (K, O_BUR):
        s = K_.st(t)
        if K_ is K:
            main = s
        z = st_z(s)
        P = np.c_[s['p'], z + .9]
        L = (P - cp) @ M
        dep = -L[:, 2]
        d = np.linalg.norm(P - cp, axis=1)
        hw, hv_ = 36 * 9 / 16 / 2 / mm, 36 / 2 / mm
        ins = (dep > -.5) & (np.abs(L[:, 0]) < dep * hw * 1.08 + 2.2) & (np.abs(L[:, 1]) < dep * hv_ * 1.08 + 2.2)
        v = s['vis'] & (ins | (d < 26))
        v &= ~((np.hypot(P[:, 0] - cp[0], P[:, 1] - cp[1]) < 1.15) & (np.abs(P[:, 2] - cp[2]) < 2.2))
        if nm in ('makro', 'okkam'):
            v &= np.hypot(P[:, 0] - MAK[0], P[:, 1] - MAK[1]) > 1.6
        ix = np.flatnonzero(v)
        ix = ix[np.argsort(d[ix])]
        mp = []
        for j in ix:
            if n >= NPOOL:
                break
            o = POOL[n]
            n += 1
            k, c, p = int(K_.kind[j]), int(s['c'][j]), float(s['ph'][j])
            if nn < NNEAR and d[j] < 24 and ins[j]:
                zen = nz < 18 and d[j] < 11
                nz += zen
                me = near_mesh(nn, k, pose(k, c, p), zen)
                nn += 1
            else:
                me = cmesh(k, c, min(int(p * NP), NP - 1))
            if o.data != me:
                o.data = me
            o.color = KC[0 if K_ is O_BUR else int(K_.side[j])]
            o.hide_render = False
            mp.append((j, o))
            if KINDS[k] == 'banner' and nf < len(SF) and c != CI['death'] and d[j] > 5.5:
                _, T = A.hand(pose(k, c, p), 'R', (0, 2.72, 0))
                cw, sw = math.cos(s['yaw'][j]), math.sin(s['yaw'][j])
                fo = SF[nf]
                nf += 1
                fo.location = (s['p'][j, 0] + cw * T[0] - sw * T[1], s['p'][j, 1] + sw * T[0] + cw * T[1], z[j] + T[2])
                fo.rotation_euler = (0, 0, WA + .3 * math.sin(j))
                fo.data = FM[int((t * 1.4 + j * .37) % 1 * FN)]
                fo.color = KC[int(K_.side[j])]
                fo.hide_render = False
        CUR['map'].append((K_, mp))
    for o in POOL[n:]:
        o.hide_render = True
    for o in SF[nf:]:
        o.hide_render = True
    for o, ph in BF:
        o.data = FM[int((t * 1.2 + ph) % 1 * FN)]
    # ---- makro okçu
    if nm == 'makro':
        o = POOL[min(n, NPOOL - 1)]
        P_, _, _ = gergin(t)
        o.data = near_mesh(NNEAR - 1, 3, P_, True)
        o.location, o.rotation_euler, o.color, o.hide_render = AP, (0, 0, AYAW), KC[0], False
    # ---- kahraman
    vis, xy, yw, P_ = hero_state(t)
    hero.hide_render = not vis
    if vis:
        hme.vertices.foreach_set('co', A.skin(HB, P_).astype(np.float32).ravel())
        hme.update()
        _, R_, T_ = A.solve(P_)
        ih = A.BI['head']
        mth = T_[ih] + R_[ih] @ (v3(0, .15, 1.605) - np.array(A.REST['head']))
        fw = R_[ih] @ v3(0, 1, -.15)
        hero_mouth = (rota(mth, yw) + v3(*xy, gz(xy)), rota(fw, yw))
    # ---- wyvern
    on, Pw = wy_pose(t)
    for o in (W.o, *W.wo.values()):
        o.hide_render = not on
    if on:
        t2 = t + SHUT / FPS
        if Z.shot(t2)[0] != i or (t < Z.IMP <= t2):
            t2 = t
        W.write(Pw, wy_pose(t2)[1], t, t2 - t)
    # ---- çevre
    cimen(t, nm)
    for o in KRT:
        o.hide_render = t < Z.IMP
    ok_ = oklar(t)
    parcacik(t, nm, cp, cq, main, ok_)
    makro_alev(t, nm, cp, cq)
    hacim(f)
    AIR['Saat'].default_value = t
    kl.energy = 290. if nm == 'kule' else 0.
    dl.energy = DOLGU.get(nm, .4)
    bpy.data.lights['gunes'].angle = math.radians(.18 if nm == 'golge' else .6)
    fz = np.array(cq.to_matrix())[:, 2]
    fz = v3(fz[0], fz[1], 0) / max(np.hypot(fz[0], fz[1]), .05) + v3(0, 0, .75)          # kameranın arkasından, yukarıdan
    dlo.rotation_quaternion = Vector(fz).to_track_quat('Z', 'Y')
    sc.view_settings.exposure = POZ.get(nm, .30)
    CUR['t'], CUR['i'] = t, i


Q_mak = DG.Quads('q_mak', Q_alev.mat, co)


def makro_alev(t, nm, cp, cq):
    """kahraman okun alevi: yakın planda ağır çekim diller, uçuşta geriye yatan küçük alev"""
    if nm not in ('makro', 'okkam'):
        Q_mak.write(np.zeros((0, 3)), None, None, None, None)
        return
    R_ = np.array(cq.to_matrix())
    X, F_ = R_[:, 0], -R_[:, 2]
    o, d = (O0, ODIR) if nm == 'makro' else ok_yol(t)
    n = 9
    k = np.arange(n) * 3.7
    p = o - d * (.025 + .105 * hr(k))[:, None] + np.stack([(hr(k, 1) - .5) * .012] * 3, -1)
    s = .017 + .015 * hr(k, 2)
    if nm == 'makro':
        ek, hiz = v3(.12, 0, 1), .55
    else:
        ek, hiz = -d + v3(0, 0, .22), 2.2
        s = s * 2.0
        X = np.cross(ek, F_)
        X = X / np.linalg.norm(X)
    p = p + ek * (s * .95)[:, None]
    x, y = bb(p, np.broadcast_to(X, p.shape), np.broadcast_to(ek, p.shape), s * .60, s * 1.25)
    Q_mak.write(p, x, y, hr(k, 3), np.stack([np.full(n, .80), np.full(n, .24 if nm == 'makro' else .5), t * hiz + hr(k, 4) * 9], -1))


def handler(scene, dg=None):
    t = scene.frame_current_final / FPS
    if Z.shot(t)[0] != CUR.get('i', -1) and 't' in CUR:          # kesme karesinde bulanıklık önceki plana sarkmasın
        t = CUR['t']
    yerlestir(t)
    if not W.o.hide_render and 't' in CUR:
        W.sub(min(max((t - CUR['t']) * FPS / SHUT, 0), 1))


bpy.app.handlers.frame_change_pre.append(handler)
sc.render.motion_blur_shutter = SHUT
sc.render.use_persistent_data = 'persist' in ARG
if 'noblur' in ARG:
    sc.render.use_motion_blur = False
out = ARG.get('out') or os.path.join(os.environ['LOCALAPPDATA'], 'Temp', 'wyv', 'kare')
os.makedirs(out, exist_ok=True)
if 'list' in ARG:
    frames = [round(float(x) * FPS) if '.' in x else int(x) for x in ARG['list'].split(',')]
else:
    a, b = map(int, ARG.get('frames', '0-2399').split('-'))
    frames = list(range(a, b + 1, int(ARG.get('step', 1))))
if 'resume' in ARG:
    frames = [f for f in frames if not os.path.exists(os.path.join(out, f'{f:04d}.jpg'))]
print('SAHNE', round(time.time() - t_start, 1), 'sn, nesne', len(bpy.data.objects), 'kare', len(frames), flush=True)
if 'prof2' in ARG:
    # süre ölçümü: örnek sayısı ve çözünürlük
    kur_kare(frames[0])
    sc.frame_set(frames[0])
    for sm, pc in ((16, 100), (16, 100), (32, 100), (48, 100), (32, 80)):
        sc.cycles.samples, sc.render.resolution_percentage = sm, pc
        sc.render.filepath = os.path.join(out, f'p_{pc}_{sm}.jpg')
        t = time.time()
        bpy.ops.render.render(write_still=True)
        print('OLCUM', pc, sm, round(time.time() - t, 2), flush=True)
    frames = []
if 'prof' in ARG:
    # süre ölçümü: hangi öğe ne kadar yavaşlatıyor
    kur_kare(frames[0])
    sc.frame_set(frames[0])
    def olc(ad):
        t = time.time()
        bpy.ops.render.render()
        print('OLCUM', ad, round(time.time() - t, 2), flush=True)
    olc('ilk')
    olc('tam')
    for ad, c in (('orman', 'orman'), ('cimen', 'cimen'), ('asker', 'asker'), ('kaya', 'kaya'), ('yapi', 'yapi'), ('arazi', 'arazi'), ('efekt', 'efekt'), ('kahraman', 'kahraman'), ('wyvern', 'wyvern'), ('tas', 'tas'), ('ok', 'ok')):
        coll(c).hide_render = True
        olc('gizle(birikimli) ' + ad)
    t = time.time()
    for q in range(10):
        sc.frame_set(frames[0], subframe=.05 * q)
    print('OLCUM frame_set', (time.time() - t) / 10)
    frames = []


class _PMC(ctypes.Structure):
    _fields_ = [('cb', ctypes.c_uint32), ('pf', ctypes.c_uint32)] + [(n, ctypes.c_size_t) for n in ('pws', 'ws', 'a', 'b', 'c', 'd', 'page', 'tepe', 'ozel')]


def bellek():
    """bu sürecin (ayrılmış, en yüksek) belleği, GB"""
    if os.name != 'nt':
        return 0., 0.
    k, p = ctypes.windll.kernel32, ctypes.windll.psapi
    k.GetCurrentProcess.restype = ctypes.c_void_p
    p.GetProcessMemoryInfo.argtypes = [ctypes.c_void_p, ctypes.c_void_p, ctypes.c_uint32]
    c = _PMC()
    c.cb = ctypes.sizeof(c)
    p.GetProcessMemoryInfo(k.GetCurrentProcess(), ctypes.byref(c), c.cb)
    return c.ozel / 2 ** 30, c.tepe / 2 ** 30


class _MS(ctypes.Structure):
    _fields_ = [('cb', ctypes.c_uint32), ('yuk', ctypes.c_uint32)] + [(n, ctypes.c_uint64) for n in ('ram', 'ram_bos', 'taahhut', 'taahhut_bos', 'v', 'v_bos', 'x')]


def kapi(sinir=90):
    """Yan yana çalışan süreçler belleği birlikte zirveye çıkarmasın: render öncesi yer açılmasını bekler, beklenen süreyi döndürür.
    Bir karenin zirvesi taban + ~3.5 GB RAM, ~6.5 GB taahhüt. Takas dosyası büyüyebilir ama diskte 8 GB boş kalmalı."""
    if os.name != 'nt' or 'kapi' not in ARG:
        return 0.
    iz, t0 = os.path.join(out, 'son_baslayan.txt'), time.time()
    while time.time() - t0 < sinir:
        c = _MS()
        c.cb = ctypes.sizeof(c)
        ctypes.windll.kernel32.GlobalMemoryStatusEx(ctypes.byref(c))
        ram, taah = c.ram_bos / 2 ** 30, c.taahhut_bos / 2 ** 30 + max(0, shutil.disk_usage(out).free / 2 ** 30 - 8)
        try:
            yeni = time.time() - os.path.getmtime(iz) < 6 and open(iz).read() != str(os.getpid())   # diğeri yeni başladı: belleği henüz görünmüyor
        except OSError:
            yeni = False
        if ram >= 6.5 and taah >= 6.5 and not yeni:
            break
        time.sleep(.25)
    try:
        with open(iz, 'w') as d:
            d.write(str(os.getpid()))
    except OSError:
        pass
    return time.time() - t0


for f in frames:
    t1 = time.time()
    kur_kare(f)
    if not W.o.hide_render:
        W.sub(0)
    sc.frame_set(f)
    bek = kapi()
    t2 = time.time()
    tmp = os.path.join(out, f'_{f:04d}.jpg')
    sc.render.filepath = tmp
    bpy.ops.render.render(write_still=True)
    os.replace(tmp, os.path.join(out, f'{f:04d}.jpg'))
    t3 = time.time()
    m = bellek()
    print(f'KARE {f} kurulum {t2 - t1 - bek:.2f} bekleme {bek:.2f} render {t3 - t2:.2f} bellek {m[0]:.1f} tepe {m[1]:.1f} GB', flush=True)
print('BITTI', len(frames), round(time.time() - t_start, 1), 'sn')
