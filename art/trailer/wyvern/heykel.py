# Wyvern heykeli: kas grupları işaretli uzaklık alanı (SDF) olarak GPU'da birleştirilir → yürüyen küplerle tek parça organik ağ + kemik ağırlıkları.
#   python heykel.py ÇIKTI.npz        (sistem Python'u: torch + skimage)
# Eksen: +y ileri, +z yukarı, +x sağ. Birim metre. Kanat açıklığı ~21 m, burundan kuyruğa ~15 m.
import sys, math
import numpy as np
import torch
from skimage.measure import marching_cubes
from scipy.spatial import cKDTree

DEV = 'cuda' if torch.cuda.is_available() else 'cpu'
TAILN = 10
BONES = ['govde', 'gogus', 'legen'] + [f'boyun{i}' for i in range(5)] + ['kafa', 'cene'] + [f'kuyruk{i}' for i in range(TAILN)] + \
        [b + s for s in 'RL' for b in ('kol', 'onkol', 'uyluk', 'baldir', 'tarak', 'parmak')]
BI = {b: i for i, b in enumerate(BONES)}
V = lambda *a: np.array(a, float)
# eklem merkezleri (dinlenme)
J = {'govde': V(0, 0, 0), 'gogus': V(0, .75, .06), 'legen': V(0, -.95, .04)}
NECK = [V(0, 1.95, .42), V(0, 2.62, .80), V(0, 3.24, 1.20), V(0, 3.86, 1.52), V(0, 4.48, 1.74), V(0, 5.02, 1.84)]
for i in range(5):
    J[f'boyun{i}'] = NECK[i]
J['kafa'] = NECK[5]
J['cene'] = NECK[5] + V(0, .22, -.20)
TB, TL = V(0, -2.0, .02), .78
for i in range(TAILN):
    J[f'kuyruk{i}'] = TB + V(0, -TL * i, -.03 * i)
LEG = {'uyluk': V(.60, -1.25, -.12), 'baldir': V(.98, -.50, -1.10), 'tarak': V(.96, -1.32, -1.92), 'parmak': V(.98, -.98, -2.62)}
ARM = {'kol': V(.82, 1.10, .46), 'onkol': V(3.02, 1.10, .46), 'bilek': V(6.02, 1.10, .46)}
for s, q in (('R', 1), ('L', -1)):
    for k, v in LEG.items():
        J[k + s] = v * (q, 1, 1)
    J['kol' + s], J['onkol' + s] = ARM['kol'] * (q, 1, 1), ARM['onkol'] * (q, 1, 1)


class SDF:
    def __init__(self):
        self.p = []

    def cap(self, bone, a, b, ra, rb, sc=(1, 1, 1), tau=None):
        """yuvarlatılmış koni; sc: kesit basıklığı (x, y, z)"""
        self.p.append(('c', bone, np.array(a, float), np.array(b, float), float(ra), float(rb), np.array(sc, float), tau))

    def ell(self, bone, c, r, rot=None):
        self.p.append(('e', bone, np.array(c, float), np.array(r, float), rot, None, None, None))

    def sym(self, kind, bone, *a, **k):
        f = getattr(self, kind)
        for s, q in (('R', 1), ('L', -1)):
            m = lambda v: np.array(v, float) * (q, 1, 1)
            if kind == 'cap':
                f(bone.replace('*', s), m(a[0]), m(a[1]), *a[2:], **k)
            else:
                f(bone.replace('*', s), m(a[0]), a[1], **k)

    def dist(self, X):
        """X [n,3] → [n, prim]"""
        out = []
        for t, _, a, b, c, d, sc, _ in self.p:
            A = torch.tensor(a, device=X.device, dtype=X.dtype)
            B = torch.tensor(b, device=X.device, dtype=X.dtype)
            if t == 'c':
                S = torch.tensor(sc, device=X.device, dtype=X.dtype)
                ab = B - A
                u = ((X - A) @ ab / (ab @ ab)).clamp(0, 1)
                q = (X - A - u[:, None] * ab) / S
                out.append(((q * q).sum(1).sqrt() - (c + (d - c) * u)) * float(min(sc)) ** .5)
            else:
                q = X - A
                if c is not None:
                    q = q @ torch.tensor(np.asarray(c), device=X.device, dtype=X.dtype)
                k0 = (q / B).norm(dim=1)
                k1 = (q / (B * B)).norm(dim=1).clamp_min(1e-6)
                out.append(k0 * (k0 - 1) / k1)
        return torch.stack(out, 1)


def rx(a):
    c, s = math.cos(a), math.sin(a)
    return np.array([[1, 0, 0], [0, c, -s], [0, s, c]])


def solid(sdf, lo, hi, h, tau, cut=None, extra=None):
    """yumuşak birleşim → ağ. cut(X, d) → d (çıkarma / oyma)"""
    lo, hi = np.array(lo, float), np.array(hi, float)
    n = np.ceil((hi - lo) / h).astype(int) + 1
    xs = [torch.arange(k, device=DEV, dtype=torch.float32) * h + float(l) for k, l in zip(n, lo)]
    vol = np.empty(n, np.float32)
    for i0 in range(0, n[0], 24):
        g = torch.stack(torch.meshgrid(xs[0][i0:i0 + 24], xs[1], xs[2], indexing='ij'), -1)
        sh = g.shape[:3]
        X = g.reshape(-1, 3)
        d = torch.cat([field(sdf, c, tau, cut, extra) for c in X.split(1500000)])
        vol[i0:i0 + 24] = d.reshape(sh).cpu().numpy()
    v, f, _, _ = marching_cubes(vol, 0., spacing=(h,) * 3)
    return v + lo, f[:, ::1]


def field(sdf, X, tau, cut, extra):
    D = sdf.dist(X)
    d = -tau * torch.logsumexp(-D / tau, 1)
    if extra is not None:
        d = d + extra(X)
    if cut is not None:
        d = cut(X, d)
    return d


def smax(a, b, k):
    h = (.5 - .5 * (b - a) / k).clamp(0, 1)
    return b * (1 - h) + a * h + k * h * (1 - h)


def weights(sdf, V_, tau):
    out = np.zeros((len(V_), len(BONES)), np.float32)
    X = torch.tensor(V_, device=DEV, dtype=torch.float32)
    bi = torch.tensor([BI[p[1]] for p in sdf.p], device=DEV)
    for i in range(0, len(X), 400000):
        w = torch.softmax(-sdf.dist(X[i:i + 400000]) / tau, 1)
        o = torch.zeros((len(w), len(BONES)), device=DEV).index_add_(1, bi, w)
        o[o < .015] = 0
        out[i:i + 400000] = (o / o.sum(1, keepdim=True)).cpu().numpy()
    return out


# ================================================================ gövde
B = SDF()
# omurga boyunca ana kütle
B.ell('gogus', (0, 1.05, .02), (.80, 1.20, .98), rx(.10))
B.ell('gogus', (0, 1.25, -.42), (.52, .95, .66), rx(.25))          # göğüs omurgası (uçuş kası kaması)
B.ell('govde', (0, .10, .02), (.70, 1.25, .80))
B.ell('legen', (0, -1.05, .05), (.64, 1.05, .70))
B.cap('gogus', (0, 1.55, .20), (0, 2.1, .50), .66, .52, (.92, 1, 1.05))
# sırt kasları, kürek
B.sym('cap', 'gogus', (.30, .35, .66), (.52, 1.50, .72), .26, .30)
B.sym('cap', 'govde', (.26, -.9, .60), (.28, .55, .70), .22, .24)
B.sym('ell', 'gogus', (.62, 1.18, .42), (.42, .62, .48))               # omuz başı
B.sym('ell', 'gogus', (.44, 1.15, -.32), (.44, .82, .58), rot=rx(.3))  # göğüs kası
B.sym('cap', 'govde', (.55, .5, -.1), (.42, -.75, -.10), .30, .24)     # böğür
for i in range(6):                                                       # kaburga izleri
    y = .55 - i * .24
    B.sym('cap', 'govde' if i > 1 else 'gogus', (.62 - .02 * i, y + .10, .30), (.52 - .035 * i, y - .12, -.42 + .03 * i), .075, .065)
# boyun: kalın, kaslı; altta gırtlak kesesi
nr = [.52, .455, .40, .355, .325, .31]
for i in range(5):
    B.cap(f'boyun{i}', NECK[i], NECK[i + 1], nr[i], nr[i + 1], (.88, 1, 1.08))
    a, b = NECK[i], NECK[i + 1]
    B.sym('cap', f'boyun{i}', a + (.17, .0, .24), b + (.14, 0, .20), .17 - .015 * i, .155 - .015 * i)      # ense tendonları
    B.sym('cap', f'boyun{i}', a + (.24, .02, -.12), b + (.19, .02, -.10), .19 - .02 * i, .17 - .02 * i)
B.cap('boyun0', (0, 1.75, -.30), (0, 2.75, .32), .34, .27, (.75, 1, 1))
B.cap('boyun1', (0, 2.70, .30), (0, 3.5, .86), .25, .20, (.7, 1, 1))
B.cap('boyun3', (0, 3.5, .86), (0, 4.5, 1.38), .19, .18, (.7, 1, 1))
# kuyruk
for i in range(TAILN):
    a = J[f'kuyruk{i}']
    b = a + V(0, -TL, -.03)
    r0, r1 = (.56 * (1 - i / TAILN) ** 1.05 + .045, .56 * (1 - (i + 1) / TAILN) ** 1.05 + .045)
    B.cap(f'kuyruk{i}', a, b, r0, r1, (.92, 1, 1.0))
    if i < 6:
        B.sym('cap', f'kuyruk{i}', a + (r0 * .55, 0, r0 * .30), b + (r1 * .55, 0, r1 * .30), r0 * .5, r1 * .5)
        B.cap(f'kuyruk{i}', a + (0, 0, r0 * .62), b + (0, 0, r1 * .62), r0 * .42, r1 * .42)
B.cap('legen', (0, -1.3, .02), (0, -2.1, .02), .62, .56, (.95, 1, 1.02))
# arka bacaklar
U, L, T, P = (LEG[k] for k in ('uyluk', 'baldir', 'tarak', 'parmak'))
B.sym('ell', 'uyluk*', (U + L) / 2 + (-.06, -.10, .16), (.34, .56, .68), rot=rx(-.70))
B.sym('cap', 'uyluk*', U, L, .46, .235)
B.sym('cap', 'uyluk*', U + (.10, .22, .02), L + (.04, .12, .10), .26, .17)
B.sym('ell', 'legen', (.46, -1.25, .10), (.40, .72, .52))
B.sym('cap', 'baldir*', L, T, .235, .105)
B.sym('ell', 'baldir*', L * .68 + T * .32 + (.02, -.14, .02), (.17, .30, .34), rot=rx(.75))
B.sym('cap', 'baldir*', L * .45 + T * .55 + (0, -.14, 0), T + (0, -.08, .03), .10, .075)       # aşil
B.sym('cap', 'tarak*', T, P, .125, .125)
B.sym('ell', 'tarak*', T, (.14, .15, .15))
B.sym('ell', 'baldir*', L + (0, .05, 0), (.21, .22, .23))
# ayak parmakları (3 ön + 1 arka)
TOES = []
for k, (ax, ln) in enumerate(((-.42, .62), (0., .74), (.42, .62))):
    d1, d2 = V(math.sin(ax), math.cos(ax), -.05), V(math.sin(ax) * .95, math.cos(ax), -.42)
    m1 = P + d1 * ln * .52 + V(0, 0, -.02)
    e1 = m1 + d2 * ln * .45
    B.sym('cap', 'parmak*', P, m1, .115, .085)
    B.sym('cap', 'parmak*', m1, e1, .098, .062)
    B.sym('ell', 'parmak*', m1 + (0, 0, .03), (.095, .10, .095))
    TOES.append((e1, d2 / np.linalg.norm(d2), .40))
d1 = V(.1, -.9, -.35)
B.sym('cap', 'parmak*', P + (0, -.02, 0), P + d1 * .34, .095, .062)
TOES.append((P + d1 * .34, V(.05, -.55, -.83), .30))
# kollar (T duruşu): üst kol kaslı, ön kol iki kemikli
S, E, Wr = ARM['kol'], ARM['onkol'], ARM['bilek']
B.sym('cap', 'kol*', S, E, .34, .20, (1, 1.05, .95))
B.sym('ell', 'kol*', S + (.72, .10, .10), (.80, .30, .28))          # biseps
B.sym('ell', 'kol*', S + (.80, -.18, -.04), (.90, .24, .24))        # triseps
B.sym('ell', 'kol*', S + (.15, .02, .06), (.52, .46, .42))          # deltoid
B.sym('cap', 'onkol*', E, Wr, .20, .125)
B.sym('ell', 'onkol*', E + (.62, .08, .05), (.75, .205, .20))
B.sym('ell', 'onkol*', E + (.70, -.12, .0), (.85, .17, .16))
B.sym('ell', 'onkol*', E + (0, -.05, 0), (.25, .24, .22))
B.sym('ell', 'onkol*', Wr, (.21, .19, .17))


def kivrim(X):
    """deri kıvrımları: boyun altı ve eklemlerde enine kırışıklar, gövdede hafif dalga"""
    y, z = X[:, 1], X[:, 2]
    nk = torch.exp(-((y - 3.0) / 1.5) ** 2) * torch.sigmoid((.35 * (y - 1.6) + .35 - z) * 7)
    w = torch.sin(y * 26 + z * 18 + 1.5 * torch.sin(X[:, 0] * 7))
    big = torch.sin(X[:, 0] * 5.1 + 1) * torch.sin(y * 4.3) * torch.sin(z * 5.7 + 2)
    return nk * w * .013 + big * .012


def govde(h=.022):
    v, f = solid(B, (-6.6, -10.2, -3.6), (6.6, 5.6, 2.6), h, .055, extra=kivrim)
    return v, f, weights(B, v, .11)


# ================================================================ kafa (yerel: kafatası tabanı = orijin, burun +y)
def kafa_sdf():
    H = SDF()
    H.ell('kafa', (0, .30, .06), (.345, .50, .315))
    H.cap('kafa', (0, -.10, -.02), (0, .35, .02), .33, .33, (.95, 1, 1))
    H.cap('kafa', (0, .55, .0), (0, 1.52, -.09), .285, .150, (1.02, 1, .82))
    H.cap('kafa', (0, .62, .20), (0, 1.42, .055), .105, .065)            # burun sırtı
    H.sym('cap', 'kafa', (.16, .22, .29), (.265, .60, .235), .085, .085)  # kaş kemiği
    H.sym('cap', 'kafa', (.265, .60, .235), (.225, .90, .125), .085, .050)
    H.sym('cap', 'kafa', (.31, .50, -.02), (.21, 1.0, -.05), .085, .055)  # elmacık
    H.sym('ell', 'kafa', (.27, .12, -.12), (.16, .32, .24))               # çene kası
    H.sym('cap', 'kafa', (.24, .55, -.155), (.125, 1.50, -.165), .062, .050)  # üst dudak
    H.cap('kafa', (-.10, 1.50, -.165), (.10, 1.50, -.165), .055, .055)
    H.sym('ell', 'kafa', (.095, 1.50, -.005), (.060, .085, .055))         # burun deliği kabartısı
    for i in range(5):
        H.sym('ell', 'kafa', (.10 + .012 * i, 1.32 - i * .13, .075 + i * .030), (.040, .055, .036))
    return H


def kafa_cut(X, d):
    ax = X[:, 0].abs()
    y, z = X[:, 1], X[:, 2]
    P = lambda a, b, c: torch.sqrt((ax - a) ** 2 + (y - b) ** 2 + (z - c) ** 2)
    d = smax(d, .092 - torch.sqrt(((ax - .325) / 1.) ** 2 + ((y - .665) / 1.25) ** 2 + ((z - .115) / .85) ** 2), .03)      # göz çukuru
    d = smax(d, .030 - torch.sqrt((ax - .125) ** 2 + ((y - 1.535) / 1.5) ** 2 + (z - .005) ** 2), .015)                      # burun deliği
    # ağız boşluğu: üst çenenin altı oyulur (damak)
    pal = torch.maximum(torch.maximum(ax - (.215 - .085 * ((y - .5) / 1.0).clamp(0, 1)), z + .115), .42 - y)
    pal = torch.maximum(pal, y - 1.44)
    d = smax(d, -pal, .03)
    d = smax(d, -(z + .215), .025) if False else torch.maximum(d, torch.where(y > .36, -(z + .205), torch.full_like(z, -1.)))
    r = torch.sin(y * 34 + 2 * torch.sin(ax * 13)) * torch.exp(-((y - 1.0) / .5) ** 2) * torch.exp(-((z - .06) / .10) ** 2)
    return d + .006 * r


def cene_sdf():
    H = SDF()
    H.sym('cap', 'cene', (.255, -.08, .04), (.225, .45, -.095), .095, .085)
    H.sym('cap', 'cene', (.225, .45, -.095), (.085, 1.27, -.085), .080, .062)
    H.cap('cene', (0, 1.28, -.10), (0, 1.22, -.10), .085, .085)
    H.cap('cene', (0, .20, -.135), (0, 1.20, -.125), .150, .075, (1.15, 1, .42))
    H.sym('ell', 'cene', (.23, .10, -.03), (.10, .24, .15))
    return H


def cene_cut(X, d):
    z, y = X[:, 2], X[:, 1]
    return d + .005 * torch.sin(y * 30) * torch.sigmoid(-(z + .16) * 40)


# ================================================================ dikenler, boynuzlar, dişler, pençeler: her biri tek kemiğe bağlı kavisli koni
HV, HF, HW, HM, HU = [], [], [], [], []       # köşe, yüz, ağırlık, malzeme (0 boynuz/kemik, 1 pençe, 2 diş), uv (boy, açı)
hn = 0


def koni(p0, d0, d1, L, r, mat, w, flat=1.0, n=10, seg=10, side=None, ridge=0.):
    """p0'dan d0 yönünde çıkıp d1'e kıvrılan koni"""
    global hn
    p0, d0, d1 = (np.asarray(x, float) for x in (p0, d0, d1))
    d0, d1 = d0 / np.linalg.norm(d0), d1 / np.linalg.norm(d1)
    t = np.linspace(0, 1, n)
    D = d0 * (1 - t)[:, None] + d1 * t[:, None]
    D /= np.linalg.norm(D, axis=1)[:, None]
    C = p0 + np.r_[np.zeros((1, 3)), np.cumsum((D[1:] + D[:-1]) / 2 * L / (n - 1), 0)]
    s = np.array((1., 0, 0)) if side is None else np.asarray(side, float)
    A = np.cross(D, s)
    A /= np.linalg.norm(A, axis=1)[:, None] + 1e-9
    Bx = np.cross(A, D)
    a = np.arange(seg) / seg * 2 * np.pi
    R = r * (1 - t) ** .82 * (1 + ridge * np.sin(t * 46)) + .002
    v = C[:, None] + A[:, None] * (np.cos(a)[None, :] * R[:, None])[..., None] + Bx[:, None] * (np.sin(a)[None, :] * R[:, None] * flat)[..., None]
    ix = np.arange(n * seg).reshape(n, seg)
    j = np.roll(ix, -1, 1)
    f = np.stack([ix[:-1], j[:-1], j[1:], ix[1:]], -1).reshape(-1, 4)
    HV.append(v.reshape(-1, 3))
    HF.append(f + hn)
    HW.append(np.repeat(np.asarray(w, np.float32)[None], n * seg, 0))
    HM.append(np.full(len(f), mat))
    HU.append(np.stack(np.broadcast_arrays(t[:, None], a[None]), -1).reshape(-1, 2))
    hn += n * seg


def bw(b):
    w = np.zeros(len(BONES), np.float32)
    w[BI[b]] = 1
    return w


def main(out):
    r = np.random.default_rng(5)
    v, f, w = govde()
    print('gövde', v.shape, f.shape, flush=True)
    kv, kf = solid(kafa_sdf(), (-.62, -.55, -.62), (.62, 1.85, .62), .0095, .030, cut=kafa_cut)
    cv, cf = solid(cene_sdf(), (-.5, -.45, -.45), (.5, 1.6, .30), .0095, .026, cut=cene_cut)
    print('kafa', kv.shape, 'çene', cv.shape, flush=True)
    K0, C0 = J['kafa'], J['cene']
    tree = cKDTree(v)
    nrm = np.zeros_like(v)
    fn = np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]])
    for k in range(3):
        np.add.at(nrm, f[:, k], fn)
    nrm /= np.linalg.norm(nrm, axis=1)[:, None] + 1e-9

    def yuzey(x, y):
        """üst yüzeyin z'si + ağırlık (sırt çizgisi)"""
        i = np.flatnonzero((np.abs(v[:, 0] - x) < .035) & (np.abs(v[:, 1] - y) < .035) & (np.abs(v[:, 0]) < 1.0) & (nrm[:, 2] > .1))
        if not len(i):
            return None
        k = i[np.argmax(v[i, 2])]
        return v[k], w[k], nrm[k]
    # ---- sırt dikenleri: enseden kuyruk ucuna; ensede yele gibi sık ve çok sıralı (referans)
    y = 4.95
    while y > -9.55:
        q = yuzey(0, y)
        if q is None:
            y -= .1
            continue
        p, ww, nn = q
        if y > 1.6:
            L, st, k = .46 + .20 * math.sin((4.95 - y) / 3.35 * math.pi), .145, 3
        elif y > -1.8:
            L, st, k = .34, .24, 1
        else:
            u = (-1.8 - y) / 7.8
            L, st, k = .46 * (1 - u) ** .7 + .10, .36 - .16 * u, 1
        back = V(0, -1.0, .55 if y > 1.6 else .75)
        up = nn * .8 + V(0, -.35, .5)
        koni(p - nn * .05, up, back, L * r.uniform(.85, 1.15), .055 + .06 * L, 0, ww, flat=.45, side=(1, 0, 0))
        for j in range(1, k):
            for q_ in (-1, 1):
                q2 = yuzey(q_ * .13 * j, y - .07)
                if q2 is None:
                    continue
                p2, w2, n2 = q2
                koni(p2 - n2 * .04, n2 + V(q_ * .15, -.5, .2), V(q_ * .35, -1.1, .35), L * r.uniform(.45, .8) * (1 - .12 * j), .042, 0, w2, flat=.55)
        y -= st * r.uniform(.9, 1.1)
    for yy in np.arange(1.2, -8.6, -.42):      # yan sıra: küçük plakalar
        for q_ in (-1, 1):
            x = .34 if yy > -2 else max(.05, .30 * (1 + (yy + 2) / 7.4))
            q2 = yuzey(q_ * x, yy + r.uniform(-.05, .05))
            if q2 is not None:
                p2, w2, n2 = q2
                koni(p2 - n2 * .03, n2 + V(0, -.7, 0), V(q_ * .3, -1.1, .2), r.uniform(.10, .20), .045, 0, w2, flat=.6, n=6, seg=8)
    # kuyruk ucu: iki yana mahmuz
    e = J[f'kuyruk{TAILN - 1}'] + V(0, -TL * .92, -.03)
    for q_ in (-1, 1):
        for k in range(3):
            koni(e + (0, .10 + .22 * k, 0), V(q_, -.45, .1), V(q_ * .55, -1, .1), .46 - .10 * k, .045, 0, bw(f'kuyruk{TAILN - 1}'), flat=.5)
    # ---- boynuzlar
    H = lambda p: K0 + V(*p)
    for q_ in (-1, 1):
        kw = bw('kafa')
        koni(H((q_ * .20, .10, .24)), V(q_ * .38, -.72, .60), V(q_ * .10, -1.0, .10), 1.18, .098, 0, kw, n=30, seg=16, ridge=.055)
        koni(H((q_ * .29, .02, .12)), V(q_ * .75, -.8, .25), V(q_ * .35, -1., .0), .62, .064, 0, kw, n=18, seg=12, ridge=.05)
        koni(H((q_ * .32, .00, -.06)), V(q_ * .8, -.75, -.05), V(q_ * .4, -1., -.12), .46, .050, 0, kw, n=14, ridge=.04)
        koni(H((q_ * .30, .04, -.24)), V(q_ * .7, -.7, -.35), V(q_ * .4, -1., -.2), .34, .040, 0, kw, n=10)
        for i in range(4):                     # kaş üstü dikenler
            koni(H((q_ * (.185 + .028 * i), .26 + .115 * i, .345 - .018 * i)), V(q_ * .35, -.5, .8), V(q_ * .3, -1, .5), .17 - .022 * i, .028, 0, kw, n=7, seg=8)
        koni(H((q_ * .03, 1.30, .10)), V(q_ * .1, -.2, 1), V(q_ * .1, -.7, .7), .10, .026, 0, kw, n=6, seg=8)
        cw = bw('cene')
        C = lambda p: C0 + V(*p)
        for i in range(6):                     # çene altı dikenler
            koni(C((q_ * (.235 - .022 * i), -.06 + .20 * i, -.13 - .015 * i)), V(q_ * .55, -.45, -.7), V(q_ * .2, -1, -.45), .20 - .018 * i, .032, 0, cw, n=7, seg=8)
        # ---- dişler
        for i in range(12):
            t = i / 11
            x, yy = .222 - .100 * t, .56 + .92 * t
            big = {10: 2.3, 9: 1.35, 5: 1.5, 4: 1.2}.get(i, .85 + .25 * r.random())
            koni(H((q_ * x, yy, -.175)), V(q_ * .10, .05, -1), V(-q_ * .05, -.35, -1), .075 * big, .0165 * big ** .55, 2, kw, n=7, seg=8)
        for i in range(11):
            t = i / 10
            x, yy = .208 - .115 * t, .42 + .82 * t
            big = {9: 2.0, 8: 1.3, 4: 1.3}.get(i, .8 + .25 * r.random())
            koni(C((q_ * x, yy, -.045 + .012 * t)), V(q_ * .12, .05, 1), V(-q_ * .02, -.35, 1), .070 * big, .0155 * big ** .55, 2, cw, n=7, seg=8)
        for i in range(2):
            koni(H((q_ * (.030 + .055 * i), 1.53 - .01 * i, -.18)), V(0, .1, -1), V(0, -.3, -1), .075, .015, 2, kw, n=6, seg=8)
            koni(C((q_ * (.025 + .045 * i), 1.30, -.03)), V(0, .1, 1), V(0, -.3, 1), .06, .013, 2, cw, n=6, seg=8)
        # ---- pençeler
        s = 'R' if q_ > 0 else 'L'
        for e1, d, L in TOES:
            m = np.array((q_, 1, 1))
            koni((e1 - d * .05) * m, (d + V(0, .25, .10)) * m, (d + V(0, -.35, -1.1)) * m, L, .068, 1, bw('parmak' + s), n=12, seg=12, side=(1, 0, 0), flat=.75)
        # dirsek ve bilek mahmuzları
        koni((ARM['onkol'] + V(.02, -.12, .06)) * (q_, 1, 1), V(q_ * .1, -1, .25), V(q_ * .5, -1, .1), .55, .075, 0, bw('onkol' + s), n=12)
    # ---- göz: küre + dil
    a, b = np.linspace(0, np.pi, 18), np.linspace(0, 2 * np.pi, 29)[:-1]
    S_ = np.stack([np.sin(a)[:, None] * np.cos(b), np.sin(a)[:, None] * np.sin(b), np.cos(a)[:, None] * np.ones_like(b)], -1)
    ix = np.arange(18 * 28).reshape(18, 28)
    ef = np.stack([ix[:-1], ix[1:], np.roll(ix, -1, 1)[1:], np.roll(ix, -1, 1)[:-1]], -1).reshape(-1, 4)
    ev = np.concatenate([(S_.reshape(-1, 3) * .078) + H((q_ * .262, .668, .118)) for q_ in (1, -1)])
    ef = np.r_[ef, ef + 18 * 28]
    en = np.concatenate([S_.reshape(-1, 3) * (q_, 1, 1) for q_ in (1, 1)])
    # dil: basık loft, çene kemiğinde
    n, seg = 26, 14
    t = np.linspace(0, 1, n)
    ang = np.arange(seg) / seg * 2 * np.pi
    wd, th = .105 * (1 - t ** 3) ** .6 + .006, .036 * (1 - t ** 4) ** .5 + .004
    c = np.stack([0 * t, .10 + 1.02 * t, -.055 + .045 * np.sin(t * 3.0) + .02 * t], -1)
    tv = c[:, None] + np.stack([np.cos(ang)[None] * wd[:, None], 0 * ang[None] + 0 * t[:, None], np.sin(ang)[None] * th[:, None] - .012 * np.exp(-(np.cos(ang)[None] / .25) ** 2) * (np.sin(ang)[None] > 0)], -1)
    ix = np.arange(n * seg).reshape(n, seg)
    tf = np.stack([ix[:-1], np.roll(ix, -1, 1)[:-1], np.roll(ix, -1, 1)[1:], ix[1:]], -1).reshape(-1, 4)
    np.savez(out, bones=np.array(BONES), J=np.array([J[b] for b in BONES]), v=v.astype(np.float32), f=f.astype(np.int32), w=w,
             kv=(kv + K0).astype(np.float32), kf=kf.astype(np.int32), cv=(cv + C0).astype(np.float32), cf=cf.astype(np.int32),
             hv=np.concatenate(HV).astype(np.float32), hf=np.concatenate(HF).astype(np.int32), hw=np.concatenate(HW), hm=np.concatenate(HM), hu=np.concatenate(HU).astype(np.float32),
             ev=ev.astype(np.float32), ef=ef.astype(np.int32), en=en.astype(np.float32), tv=(tv.reshape(-1, 3) + C0).astype(np.float32), tf=tf.astype(np.int32), wrist=ARM['bilek'])
    print('boynuz/diken köşe', hn, 'kaydedildi', out)


if __name__ == '__main__':
    main(sys.argv[1])
