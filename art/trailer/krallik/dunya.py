# Ada + yerleşim + savaş simülasyonu → dunya.npz (sistem python'u ile çalışır: numpy + scipy)
#   python dunya.py geo.json çıktı.npz
# geo.json = oyunun canlı haritası (server/worldgen.js, tohum 254052): kıyı çizgisi ve 8 krallığın yeri buradan gelir.
import json, math, sys, os
import numpy as np
from scipy.ndimage import gaussian_filter, zoom, map_coordinates
from scipy.spatial import cKDTree
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import importlib
Z = importlib.import_module(os.environ.get('ZAMAN', 'zaman'))

RING = 258.0            # kalelerin merkeze uzaklığı (m)
EXT, STEP = 430.0, 0.6
BASE = 15.0             # ada düzlüğünün denizden yüksekliği
KINDS = ['knight', 'arms', 'spear', 'archer', 'banner', 'torch', 'h_knight', 'h_spear', 'h_banner']
CLIP = ['idle', 'walk', 'run', 'attack', 'slash', 'block', 'cheer', 'shoot', 'death', 'death2', 'hidle', 'gallop', 'hattack', 'hwalk']
CI = {c: i for i, c in enumerate(CLIP)}
geo = json.load(open(sys.argv[1], encoding='utf-8'))
rng = np.random.default_rng(254052)
ss = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((np.asarray(x, float) - a) / (b - a), 0, 1))
wrap = lambda a: (a + math.pi) % (2 * math.pi) - math.pi

# ---------------------------------------------------------------- harita → halka
flat = lambda p: ((p[0] - 1550.), -(p[1] - 1000.) * 1.3)
sp = [flat((geo['zones'][i]['cx'], geo['zones'][i]['cy'])) for i in (0, 2, 4, 6, 8, 10, 12, 14)]
TH = np.array([math.atan2(y, x) for x, y in sp])
SR = np.array([math.hypot(*p) for p in sp])
cst = np.array([flat(p) for e in geo['edges'] if e['zoneB'] == -1 for p in e['path']])
ca, cr = np.arctan2(cst[:, 1], cst[:, 0]), np.hypot(cst[:, 0], cst[:, 1])
o = np.argsort(TH)
ringr = np.interp(ca, np.r_[TH[o][-1] - 2 * math.pi, TH[o], TH[o][0] + 2 * math.pi], np.r_[SR[o][-1], SR[o], SR[o][0]])
rel = cr / ringr
q = np.argsort(ca)
grid_a = np.linspace(-math.pi, math.pi, 1441)
coast = np.interp(grid_a, np.r_[ca[q][-1] - 2 * math.pi, ca[q], ca[q][0] + 2 * math.pi], np.r_[rel[q][-1], rel[q], rel[q][0]])
coast = np.convolve(np.r_[coast[-9:-1], coast, coast[1:9]], np.ones(9) / 9, 'same')[8:-8]
coast = (coast - coast.mean()) * 1.1
COAST = np.clip(RING * (1.295 + coast), 312, 356)


def fbm(scale, octv=6, rough=.5, ridged=False, seed=0):
    r = np.random.default_rng(seed)
    n = int(2 * EXT / STEP) + 1
    out, amp, s = np.zeros((n, n), np.float32), 1., scale
    tot = 0
    for _ in range(octv):
        m = int(2 * EXT / s) + 5
        g = r.standard_normal((m, m)).astype(np.float32)
        c = np.linspace(1.5, 1.5 + 2 * EXT / s, n)
        v = map_coordinates(g, np.meshgrid(c, c, indexing='ij'), order=3, mode='reflect') * .62
        if ridged:
            v = 1 - np.abs(v) * 1.5
            v = np.maximum(v, 0) ** 2 * 2 - 1
            if tot:
                v *= np.clip(out / tot * .5 + .75, .15, 1.2)
        out += v * amp
        tot += amp
        amp *= rough
        s *= .5
        if s < STEP * 1.6:
            break
    return out / tot


n = int(2 * EXT / STEP) + 1
ax = np.linspace(-EXT, EXT, n)
X, Y = np.meshgrid(ax, ax, indexing='ij')
Rr, A = np.hypot(X, Y), np.arctan2(Y, X)
w1, w2 = fbm(60, 5, .5, seed=1), fbm(60, 5, .5, seed=2)
sd = np.interp(wrap(A + w1 * .03), grid_a, COAST) - Rr + w2 * 7.0          # kıyıya uzaklık (+ kara)
# kuzey ışığı gibi açısal uzaklık: en yakın krallık ekseni ve sınır
dA = np.abs(wrap(A[..., None] - TH))
near = dA.min(-1)
srt = np.sort(TH)
mids = (srt + np.r_[srt[1:], srt[0] + 2 * math.pi]) / 2
dM = np.abs(wrap(A[..., None] - mids)).min(-1)
perp = np.sin(np.minimum(dM, 1.2)) * Rr + w1 * 9                          # sınır sırtına dik uzaklık (m)
cliff = ss(.10, .30, near * 0 + dM) * .85 + .15                           # kale altı yalıyar, aralar kumsal
wid = 7 + (1 - cliff) * 46
land = ss(-2, wid, sd)
rid = fbm(95, 8, .52, ridged=True, seed=5)
mt = ss(42, 12, perp) * ss(168, 232, Rr) * ss(4, 60, sd)
h = -9 + (BASE + 9) * land ** (1.35 - .5 * cliff)
h += mt * (22 + 52 * np.clip(rid * .75 + .45, 0, 1.5)) * (.72 + .28 * np.sin(A * 5 + 1))
h += land * (fbm(70, 6, .5, seed=8) * 2.0 * ss(90, 150, Rr) + fbm(26, 6, .52, seed=9) * .55)
h += (1 - land) * ss(-40, 0, sd) * fbm(16, 5, .6, seed=12) * 2.4 + land * (1 - ss(0, 24, sd)) * fbm(11, 5, .6, ridged=True, seed=13) * 2.6 * cliff
road = np.zeros_like(h)
plot = np.zeros_like(h)
rw = fbm(22, 3, .5, seed=20) * 1.6
for k in range(8):
    c, s = math.cos(TH[k]), math.sin(TH[k])
    ly = RING - (X * c + Y * s)
    lx = -(-X * s + Y * c)
    # düzlük: kale tabanı + savunma hattı + ordu sahası
    f = np.maximum(ss(58, 47, np.hypot(lx, ly)), ss(74, 62, np.abs(lx) + w1 * 3) * ss(30, 44, ly) * ss(250, 60, ly))
    plot = np.maximum(plot, f)
    road = np.maximum(road, ss(3.6, 2.3, np.abs(lx + rw * ss(150, 170, ly))) * ss(40, 46, ly) * ss(262, 240, ly))
plot = np.maximum(plot, ss(150, 118, Rr))
und = fbm(34, 5, .5, seed=30) * .50
h = h * (1 - plot) + (BASE + und * ss(60, 110, 400 - Rr * 0)) * plot
road = np.maximum(road, ss(3.4, 2.2, np.abs(Rr - 172 + rw)) * ss(6, 20, perp + 14))
road = np.maximum(road, ss(16, 11, Rr + rw * 2))
h -= road * .22
trod = ss(150, 60, Rr + w1 * 14) * .85                                   # çiğnenmiş savaş meydanı
h += ss(22, 7, Rr) * 2.2                                                 # ortadaki dikilitaş tepesi
h = gaussian_filter(h, .5).astype(np.float32)


def H(x, y):
    return map_coordinates(h, [(np.asarray(x) + EXT) / STEP, (np.asarray(y) + EXT) / STEP], order=1, mode='nearest')


gx, gy = np.gradient(h, STEP)
slope = np.hypot(gx, gy)


def loc2w(k, p):
    """krallık yerel (x sağ, y düşmana) → dünya"""
    a = TH[k] + math.pi / 2
    c, s = math.cos(a), math.sin(a)
    p = np.atleast_2d(p)
    return np.stack([RING * math.cos(TH[k]) + c * p[:, 0] - s * p[:, 1], RING * math.sin(TH[k]) + s * p[:, 0] + c * p[:, 1]], -1)


# ---------------------------------------------------------------- yapılar: (tür, krallık, x, y, yerel açı)
B = []
for k in range(8):
    B.append(('kale', k, 0, 0, 0))
    B.append(('hat_kapisi', k, 0, 72, 0))
    for s in (-1, 1):
        B += [('ates', k, s * 24, 72, 0), ('mancinik_k', k, s * 43, 72, 0), ('cift', k, s * 61, 70, 0), ('okcu', k, s * 33.5, 61, 0), ('okcu', k, s * 14, 59, 0),
              ('sur_10', k, s * 15.1, 72, 0), ('sur_9', k, s * 32.3, 72, 0), ('sur_8', k, s * 52.8, 71.5, 0),
              ('kusatma', k, s * 20, 91, 0), ('kusatma', k, s * 36, 91, 0), ('otag', k, s * 10, 84, 0),
              ('kazik', k, s * 28, 98.5, 0), ('kazik', k, s * 47, 96, 0)]
        B += [('cadir', k, s * (24 + 5.2 * i), 81.5, 0) for i in range(6)]
    B.append(('fener', k, 54, 38, 0))
    B.append(('fener', k, -54, 38, 0))
    for i in range(7):
        s = -1 if i % 2 else 1
        B.append((f'ev_{i % 3}', k, s * (57 + 3 * (i % 3)), 49 - (i // 2) * 11 + (3 if s < 0 else 0), s * (.4 + .9 * i)))
B = [b for b in B if not (b[0] == 'ev_0' and abs(b[2]) < 1)]
bx = []
for t, k, x, y, a in B:
    w = loc2w(k, (x, y))[0]
    bx.append((w[0], w[1], float(H(w[:1], w[1:])[0]), TH[k] + math.pi / 2 + a, k))
bx = np.array(bx)

# ---------------------------------------------------------------- ordular (yerel düzen; her blok cetvelle dizilmiş gibi)
U = []                  # tür, krallık, x, y


def block(kind, k, cx, cy, nx, ny, dx=1.35, dy=1.75, edge=None):
    for j in range(ny):
        for i in range(nx):
            kd = kind
            if edge and j == 0 and i in edge:
                kd = 'banner' if not kind.startswith('h_') else 'h_banner'
            U.append((KINDS.index(kd), k, cx + (i - (nx - 1) / 2) * dx + rng.normal(0, .05), cy - j * dy + rng.normal(0, .05)))


for k in range(8):
    for i, cx in enumerate((-30.5, -11.5, 11.5, 30.5)):
        block('spear', k, cx * .97, 139, 11, 6, edge=(0, 5, 10))
        block('knight' if i in (1, 2) else 'arms', k, cx, 126, 11, 5, edge=(0, 10))
    for s in (-1, 1):
        block('h_knight' if k % 2 else 'h_spear', k, s * 40, 114, 7, 4, 2.4, 3.6, edge=(0, 3, 6))
        block('archer', k, s * 15.5, 114, 15, 4, 1.5, 1.9, edge=(0, 14))
    # komutan ve sancak muhafızları
    U.append((KINDS.index('h_knight'), k, 0, 148.5))
    for s in (-1, 1):
        U.append((KINDS.index('h_banner'), k, s * 3.2, 146.5))
        U.append((KINDS.index('h_banner'), k, s * 6.2, 144.5))
        for j in range(5):
            U.append((KINDS.index('torch'), k, s * 2.9, 138 - j * 6.5))
            U.append((KINDS.index('torch'), k, s * 21.2, 138 - j * 6.5))
U = np.array(U)
N = len(U)
kind, king = U[:, 0].astype(int), U[:, 1].astype(int)
P0 = np.zeros((N, 2))
for k in range(8):
    m = king == k
    P0[m] = loc2w(k, U[m, 2:4])
yaw0 = TH[king] + math.pi / 2
cav = np.array([KINDS[q].startswith('h_') for q in kind])
arch = kind == KINDS.index('archer')
print('asker', N, 'atlı', cav.sum())

# ---------------------------------------------------------------- savaş
T0 = getattr(Z, 'T0', Z.bar(12))                  # sessizlikte ağır adımla yürüyüş, patlamadan hemen önce hücum
F0 = int(T0 * 30)
NF = getattr(Z, 'SIMF', Z.FRAMES) - F0
dt = 1 / 30
pos, yaw = P0.copy(), yaw0.copy()
vel = np.zeros((N, 2))
clip, ph = np.zeros(N, int), rng.random(N)
clip[cav] = CI['hidle']
state = np.zeros(N, int)        # 0 bekler 1 koşar 2 dövüşür 3 ölü
t_state = np.zeros(N)
row = U[:, 3]
TC = Z.SAVAS - .35
start = TC + np.clip((148 - row) / 70, 0, .7) + rng.random(N) * .2
lx0 = U[:, 2]
vmax = np.where(cav, rng.uniform(9.2, 11.0, N), rng.uniform(6.5, 7.5, N))
out_p, out_y, out_c, out_f = (np.zeros((NF, N, 2), np.float32), np.zeros((NF, N), np.float32), np.zeros((NF, N), np.uint8), np.zeros((NF, N), np.float32))
deaths, hits = [], []
ph0c = rng.random(N)
swing, swclip = np.full(N, -9.), np.zeros(N, int)
PER = 3 * Z.BEAT
foe = np.full(N, -1)
side = rng.choice((-1, 1), N)
for f in range(NF):
    t = T0 + f * dt
    alive = state != 3
    march = (state == 0) & ~arch & (t < TC)
    go = alive & (state == 0) & (t >= start) & ~arch
    state[go] = 1
    ga = alive & arch & (state == 0) & (t > Z.CARPISMA + 1.5)
    state[ga] = 1
    ai = np.flatnonzero(alive)
    tree = cKDTree(pos[ai])
    d, j = tree.query(pos[ai], k=9, distance_upper_bound=26 if t > Z.CARPISMA - 1.7 else 7)
    ok = np.isfinite(d)
    J = ai[np.where(ok, j, 0)]
    enemy = ok & (king[J] != king[ai][:, None])
    has = enemy.any(1)
    fi = enemy.argmax(1)
    fo = J[np.arange(len(ai)), fi]
    fd = np.where(has, d[np.arange(len(ai)), fi], 1e9)
    foe[:] = -1
    foe[ai[has]] = fo[has]
    dist = np.full(N, 1e9)
    dist[ai] = fd
    reach = np.where(cav, 2.6, 1.55)
    run = state == 1
    eng = run & (dist < reach) & (t > Z.CARPISMA - .75)
    state[eng] = 2
    back = (state == 2) & (dist > reach + 1.0) & (t - swing > PER * .9)
    state[back] = 1
    # ---- koşu
    run = state == 1
    cdir = -pos / np.maximum(np.hypot(*pos.T), 1e-3)[:, None]
    r = np.hypot(*pos.T)
    tang = np.stack([-cdir[:, 1], cdir[:, 0]], -1) * side[:, None]
    want = cdir + tang * ss(46, 12, r)[:, None] * 1.6
    outw = np.stack([np.cos(TH[king] + math.pi / 2), np.sin(TH[king] + math.pi / 2)], -1)      # yerel +x
    want += outw * (np.clip(lx0 / 45, -1, 1) * .42 * ss(45, 80, r))[:, None]
    tgt = run & (foe >= 0) & (t > Z.CARPISMA - .75)
    df = pos[foe] - pos
    want[tgt] = df[tgt] / np.maximum(np.hypot(*df[tgt].T), 1e-3)[:, None]
    # dikilitaş tepesinin çevresinden dolan
    inn = r < 11
    want[inn] += -cdir[inn] * 1.5 + tang[inn]
    sp_ = vmax * ss(0, 1.1, t - np.maximum(start, np.where(arch, Z.CARPISMA + 1.5, 0)))
    sp_ = np.where(t > Z.CARPISMA + .6, sp_ * .62, sp_)
    v = want / np.maximum(np.hypot(*want.T), 1e-3)[:, None] * sp_[:, None]
    v[~run] = 0
    v[march] = cdir[march] * 1.45 * float(ss(T0, T0 + .8, t))
    # ---- itişme (üst üste binme yok)
    rad = np.where(cav, 1.15, .46)
    pr = tree.query_pairs(2.3, output_type='ndarray')
    if len(pr):
        a, b = ai[pr[:, 0]], ai[pr[:, 1]]
        dd = pos[a] - pos[b]
        L = np.maximum(np.hypot(*dd.T), 1e-3)
        m = rad[a] + rad[b] - L
        g = m > 0
        fpush = dd[g] / L[g][:, None] * m[g][:, None] * 5.0
        mv = np.zeros((N, 2))
        same = np.where(king[a[g]] == king[b[g]], .55, 1.)
        fpush *= same[:, None]
        wa = np.where(cav[a[g]], .3, 1) * (state[a[g]] > 0)
        wb = np.where(cav[b[g]], .3, 1) * (state[b[g]] > 0)
        np.add.at(mv, a[g], fpush * wa[:, None])
        np.add.at(mv, b[g], -fpush * wb[:, None])
        L2 = np.hypot(*mv.T)
        mv *= np.minimum(1, 2.6 / np.maximum(L2, 1e-3))[:, None]
        v += mv
    k_ = np.where(state == 2, .35, .16)
    vel += (v - vel) * k_[:, None]
    vel[(state == 0) & ~march] = 0
    vel[march] = v[march]
    vel[state == 3] *= .86
    pos += vel * dt
    # ---- yön
    face = np.where((state == 2)[:, None] & (foe >= 0)[:, None], df, vel)
    mv = np.hypot(*face.T) > .6
    ty = np.arctan2(-face[:, 0], face[:, 1])
    dy = wrap(ty - yaw)
    yaw += np.where(mv & (state != 3) & (state != 0), np.clip(dy, -.16, .16), 0)
    # ---- klipler
    spd = np.hypot(*vel.T)
    m = run
    clip[m & cav], clip[m & ~cav] = CI['gallop'], CI['run']
    ph[m & cav] += spd[m & cav] * dt / 5.2
    ph[m & ~cav] += np.maximum(spd[m & ~cav], 1.2) * dt / 2.75
    idle = (state == 0) & ~march
    clip[march] = np.where(cav[march], CI['hwalk'], CI['walk'])
    ph[march] = ((t - T0) / (4 * Z.BEAT) + (P0[march, 0] * 0)) % 1          # herkes aynı adımda, davulla
    ph[march & cav] = (ph0c + (t - T0) / 1.5)[march & cav] % 1
    ph[idle] += dt / 3.2
    # okçular bekler ve vuruşta yaylım atar
    sh = idle & arch & (t > Z.SAVAS - .9)
    clip[sh] = CI['shoot']
    ph[sh] = (((t - Z.SAVAS) / (4 * Z.BEAT) + .5) % 1 + (rng.random(sh.sum()) - .5) * 0)
    roar = idle & ~arch & (t < start)
    clip[roar & ~cav] = CI['cheer']
    # dövüş: her savuruş vuruş ızgarasında başlar, darbe ortasında iner
    ft = np.flatnonzero(state == 2)
    new = ft[t - swing[ft] >= PER]
    if len(new):
        gsl = np.floor(t / Z.BEAT) * Z.BEAT
        swing[new] = gsl + rng.integers(0, 3, len(new)) * Z.BEAT * (swing[new] < 0)
        swclip[new] = rng.choice((CI['attack'], CI['slash'], CI['block']), len(new), p=(.42, .38, .20))
    ph[ft] = np.clip((t - swing[ft]) / PER, 0, 1)
    clip[ft] = np.where(cav[ft], CI['hattack'], swclip[ft])
    hit = ft[(ph[ft] >= .5) & (ph[ft] - dt / PER < .5) & (clip[ft] != CI['block'])]
    for i in hit:
        e = foe[i]
        if e >= 0 and state[e] in (1, 2) and dist[i] < reach[i] + .6:
            kill = rng.random() < (.30 if not cav[i] else .6) and not cav[e]
            hits.append((t, *(pos[i] * .4 + pos[e] * .6), kill))
            if kill:
                state[e], t_state[e] = 3, t
                clip[e] = CI['death'] if rng.random() < .6 else CI['death2']
                dr = (pos[e] - pos[i]) / max(np.hypot(*(pos[e] - pos[i])), .1)
                vel[e] = dr * (2.4 if not cav[i] else 6.0)
                yaw[e] = math.atan2(dr[0], -dr[1])
                deaths.append((t, e))
    dd_ = state == 3
    ph[dd_] = np.clip((t - t_state[dd_]) / 1.15, 0, 1)
    out_p[f], out_y[f], out_c[f], out_f[f] = pos, yaw, clip, ph
    if f % 90 == 0:
        print(f'{t:5.1f} sn koşan {(state == 1).sum()} dövüşen {(state == 2).sum()} ölü {(state == 3).sum()} en yakın r {np.percentile(np.hypot(*pos.T), 10):.0f}', flush=True)

# ---------------------------------------------------------------- ağaçlar ve kayalar
cand = rng.uniform(-345, 345, (60000, 2))
hz = H(cand[:, 0], cand[:, 1])
idx = ((cand + EXT) / STEP).astype(int)
sl, pl, rd, mm, sdd = (a[idx[:, 0], idx[:, 1]] for a in (slope, plot, road, mt, sd))
dens = fbm(45, 4, .5, seed=40)[idx[:, 0], idx[:, 1]]
good = (hz > 8) & (sl < 1.0) & (pl < .05) & (rd < .05) & (sdd > 9) & (hz < 62) & (dens + .9 * mm > .12)
tr = cand[good]
keep, kt = [], cKDTree(tr)
used = np.zeros(len(tr), bool)
for i in range(len(tr)):
    if not used[i]:
        keep.append(i)
        used[kt.query_ball_point(tr[i], 3.1)] = True
tr = tr[keep]
trees = np.c_[tr, H(tr[:, 0], tr[:, 1]) - .2, rng.uniform(.7, 1.35, len(tr)), rng.uniform(0, 6.28, len(tr)), rng.integers(0, 4, len(tr))]
aa = rng.uniform(-math.pi, math.pi, 2600)
rr = np.interp(aa, grid_a, COAST) + rng.normal(2, 7, 2600)
rk = np.stack([np.cos(aa) * rr, np.sin(aa) * rr], -1)
rocks = np.c_[rk, H(rk[:, 0], rk[:, 1]) - .3, rng.lognormal(.15, .6, len(rk)), rng.uniform(0, 6.28, len(rk)), rng.integers(0, 4, len(rk))]
print('ağaç', len(trees), 'kaya', len(rocks), 'ölü', len(deaths), 'darbe', len(hits), 'yükseklik', h.min(), h.max())
np.savez(sys.argv[2], h=h, road=road.astype(np.float32), trod=trod.astype(np.float32), sd=sd.astype(np.float32), TH=TH, mids=mids, btype=np.array([b[0] for b in B]), b=bx,
         kind=kind, king=king, P0=P0.astype(np.float32), yaw0=yaw0.astype(np.float32), F0=F0, p=out_p, y=out_y, c=out_c, f=out_f, ph0=rng.random(N).astype(np.float32),
         trees=trees, rocks=rocks, coast=COAST, grid_a=grid_a, hits=np.array(hits), deaths=np.array(deaths))
from PIL import Image
L = np.clip((.5 + .5 * (-(gx * .7 + gy * .7)) / np.sqrt(1 + slope ** 2)), 0, 1)
im = np.stack([L * 255 * (h > 0) + (h <= 0) * 40, L * 255 * (h > 0) + (h <= 0) * 70, L * 220 * (h > 0) + (h <= 0) * 120], -1)
im[road > .5] = (150, 110, 70)
for ff, col in ((NF - 1, None),):
    pass
pal = [(46, 134, 222), (224, 60, 60), (39, 174, 96), (230, 161, 25), (142, 68, 173), (14, 165, 183), (230, 104, 34), (214, 61, 127)]
im2 = im.copy()
for fr_, I in ((0, im), (int((Z.CARPISMA + 5) * 30) - F0, im2)):
    for (x, y), k in zip(out_p[fr_], king):
        i, j = int((x + EXT) / STEP), int((y + EXT) / STEP)
        I[i - 1:i + 1, j - 1:j + 1] = pal[k]
for x, y, *_ in bx:
    i, j = int((x + EXT) / STEP), int((y + EXT) / STEP)
    im[i - 3:i + 3, j - 3:j + 3] = (255, 255, 255)
Image.fromarray(np.concatenate([np.rot90(im), np.rot90(im2)], 1).clip(0, 255).astype(np.uint8)).resize((1800, 900)).save(sys.argv[2].replace('.npz', '.png'))
