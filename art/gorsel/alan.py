# Kule İttifakı — uzaklık alanıyla modelleme: yumuşak birleşen ilkel biçimler → kapalı, düzgün ağ (openvdb, Blender içinde).
#
#   A = Alan((-.1, -.1, 0), (.1, .1, .3), .0012)      kutu ve hücre boyu (m)
#   A.ekle(elips((0, 0, .15), (.08, .10, .08)))       A.ekle(b, k=.01) yumuşak birleşim · A.cikar(b, k) oyuk · A.kes(b, k) kesişim
#   V, F = A.ag()                                     köşeler (n×3), dörtgenler (m×4)
# Biçim: (işlev(x, y, z) → uzaklık, alt köşe, üst köşe). ayna(b): x'te eşini de ekler.
import numpy as np

BANT = .08          # yumuşak birleşim payı k (en çok .05) bundan küçük kalmalı: yoksa uzaktaki boş hücreler sahte yüzeye döner


def _kut(*p):
    p = np.array(p, float); return p.min(0), p.max(0)


def elips(c, r, don=None):
    c, r = np.array(c, np.float32), np.array(r, np.float32); D = None if don is None else np.array(don, np.float32)
    def f(x, y, z):
        x, y, z = x - c[0], y - c[1], z - c[2]
        if D is not None: x, y, z = (D[0, i] * x + D[1, i] * y + D[2, i] * z for i in range(3))
        a = np.sqrt((x / r[0]) ** 2 + (y / r[1]) ** 2 + (z / r[2]) ** 2); b = np.sqrt((x / r[0] ** 2) ** 2 + (y / r[1] ** 2) ** 2 + (z / r[2] ** 2) ** 2)
        return a * (a - 1) / np.maximum(b, 1e-6)
    R = r if D is None else np.full(3, r.max()); return f, c - R, c + R


def kapsul(a, b, ra, rb=None):
    a, b = np.array(a, np.float32), np.array(b, np.float32); rb = ra if rb is None else rb; d = b - a; L = max(float(d @ d), 1e-12)
    def f(x, y, z):
        t = np.clip(((x - a[0]) * d[0] + (y - a[1]) * d[1] + (z - a[2]) * d[2]) / L, 0, 1)
        return np.sqrt((x - a[0] - t * d[0]) ** 2 + (y - a[1] - t * d[1]) ** 2 + (z - a[2] - t * d[2]) ** 2) - (ra + (rb - ra) * t)
    m = max(ra, rb); lo, hi = _kut(a, b); return f, lo - m, hi + m


def zincir_(noktalar, r):
    """Noktalardan geçen kalınlığı değişen yol (kapsül dizisi)"""
    r = list(r) if hasattr(r, '__len__') else [r] * len(noktalar); K = [kapsul(noktalar[i], noktalar[i + 1], r[i], r[i + 1]) for i in range(len(noktalar) - 1)]
    def f(x, y, z):
        d = K[0][0](x, y, z)
        for k in K[1:]: d = np.minimum(d, k[0](x, y, z))
        return d
    return f, np.min([k[1] for k in K], 0), np.max([k[2] for k in K], 0)


def kutu(c, h, yuv=0.0, don=None):
    c, h = np.array(c, np.float32), np.array(h, np.float32); D = None if don is None else np.array(don, np.float32)
    def f(x, y, z):
        x, y, z = x - c[0], y - c[1], z - c[2]
        if D is not None: x, y, z = (D[0, i] * x + D[1, i] * y + D[2, i] * z for i in range(3))
        q = [np.abs(v) - (e - yuv) for v, e in zip((x, y, z), h)]
        return np.sqrt(sum(np.maximum(v, 0) ** 2 for v in q)) + np.minimum(np.maximum(np.maximum(q[0], q[1]), q[2]), 0) - yuv
    R = h if D is None else np.full(3, np.linalg.norm(h)); return f, c - R, c + R


def yarim(p, n):
    """n yönündeki yarım uzay (n tarafı dolu)"""
    p, n = np.array(p, np.float32), np.array(n, np.float32); n = n / np.linalg.norm(n)
    return (lambda x, y, z: -((x - p[0]) * n[0] + (y - p[1]) * n[1] + (z - p[2]) * n[2])), np.full(3, -1e3), np.full(3, 1e3)


def ayna(b):
    f, lo, hi = b
    def g(x, y, z): return np.minimum(f(x, y, z), f(-x, y, z))
    m = max(abs(lo[0]), abs(hi[0])); return g, np.array([-m, lo[1], lo[2]]), np.array([m, hi[1], hi[2]])


class Alan:
    def __init__(s, lo, hi, vox):
        s.vox = vox; s.lo = np.array(lo, float); s.n = np.ceil((np.array(hi, float) - s.lo) / vox).astype(int) + 1
        s.d = np.full(s.n, BANT, np.float32); s.ek = [(s.lo[i] + np.arange(s.n[i]) * vox).astype(np.float32) for i in range(3)]

    def _dilim(s, lo, hi, pay):
        a = np.clip(np.floor((np.asarray(lo) - pay - s.lo) / s.vox).astype(int), 0, s.n); b = np.clip(np.ceil((np.asarray(hi) + pay - s.lo) / s.vox).astype(int) + 1, 0, s.n)
        return tuple(slice(i, j) for i, j in zip(a, b))

    def _hesap(s, b, k):
        q = s._dilim(b[1], b[2], min(BANT, .045 + k)); x, y, z = (s.ek[i][q[i]] for i in range(3))
        if min(len(x), len(y), len(z)) == 0: return None, None
        return q, np.clip(np.asarray(b[0](x[:, None, None], y[None, :, None], z[None, None, :]), np.float32) * np.ones((len(x), len(y), len(z)), np.float32), -BANT, BANT)

    def ekle(s, b, k=0.0):
        q, e = s._hesap(b, k)
        if q is None: return s
        a = s.d[q]
        if k > 0: h = np.clip(.5 + .5 * (e - a) / k, 0, 1); s.d[q] = e * (1 - h) + a * h - k * h * (1 - h)
        else: s.d[q] = np.minimum(a, e)
        return s

    def cikar(s, b, k=0.0):
        q, e = s._hesap(b, k)
        if q is None: return s
        a, e = s.d[q], -e
        if k > 0: h = np.clip(.5 - .5 * (e - a) / k, 0, 1); s.d[q] = e * (1 - h) + a * h + k * h * (1 - h)
        else: s.d[q] = np.maximum(a, e)
        return s

    def kes(s, b, k=0.0):
        x, y, z = s.ek; e = np.clip(np.asarray(b[0](x[:, None, None], y[None, :, None], z[None, None, :]), np.float32) * np.ones(s.n, np.float32), -BANT, BANT)
        if k > 0: h = np.clip(.5 - .5 * (e - s.d) / k, 0, 1); s.d = e * (1 - h) + s.d * h + k * h * (1 - h)
        else: s.d = np.maximum(s.d, e)
        return s

    def kabart(s, fn):
        """fn(x, y, z) → m: yüzeyi dışa iter (kumaş kıvrımı, kırışık). Yalnız yüzeye 2 cm'den yakın hücrelerde hesaplanır; x, y, z düz dizidir"""
        i, j, k = np.nonzero(np.abs(s.d) < .02); s.d[i, j, k] -= np.asarray(fn(s.ek[0][i], s.ek[1][j], s.ek[2][k]), np.float32); return s

    def sis(s, m):
        """Yüzeyi m kadar dışa büyüt"""
        s.d = s.d - m; return s

    def kopya(s):
        y = object.__new__(Alan); y.__dict__.update(s.__dict__); y.d = s.d.copy(); return y

    def kirp(s, lo, hi):
        """Aynı ızgaranın alt kutusu (kopya)"""
        i = np.clip(np.rint((np.asarray(lo) - s.lo) / s.vox).astype(int), 0, s.n - 2); j = np.clip(np.rint((np.asarray(hi) - s.lo) / s.vox).astype(int) + 1, i + 2, s.n); y = object.__new__(Alan); y.vox = s.vox; y.lo = s.lo + i * s.vox; y.n = j - i
        y.d = s.d[i[0]:j[0], i[1]:j[1], i[2]:j[2]].copy(); y.ek = [s.ek[k][i[k]:j[k]] for k in range(3)]; return y

    def kabuk(s, ic):
        """İçi boş kabuk: s eksi ic alanı (aynı ızgara)"""
        s.d = np.maximum(s.d, -ic.d); return s

    def oku(s, P):
        """Noktalarda uzaklık (üç doğrusal)"""
        q = (np.asarray(P) - s.lo) / s.vox; i = np.clip(np.floor(q).astype(int), 0, s.n - 2); f = np.clip(q - i, 0, 1); r = 0
        for a in (0, 1):
            for b in (0, 1):
                for c in (0, 1): r = r + s.d[i[:, 0] + a, i[:, 1] + b, i[:, 2] + c] * (f[:, 0] if a else 1 - f[:, 0]) * (f[:, 1] if b else 1 - f[:, 1]) * (f[:, 2] if c else 1 - f[:, 2])
        return r

    def ag(s, duz=1):
        import openvdb as vdb
        d = s.d.copy(); d[[0, -1]] = BANT; d[:, [0, -1]] = BANT; d[:, :, [0, -1]] = BANT
        g = vdb.FloatGrid(BANT); g.copyFromArray(d); g.transform = vdb.createLinearTransform(voxelSize=s.vox); V, F = g.convertToQuads(0.0); V = V + s.lo; F = F.astype(np.int64)
        if len(V) == 0: raise ValueError('alan boş: yüzey yok')
        if duz: V = yumusat(V, F, duz)
        return V.astype(np.float32), F


def _kenar(F):
    E = np.vstack([F[:, [i, (i + 1) % F.shape[1]]] for i in range(F.shape[1])]); return np.unique(np.sort(E, 1), axis=0)


def yumusat(V, F, tur, lam=.5, geri=-.53):
    """Taubin: küçük basamakları siler, hacmi korur"""
    E = _kenar(F); n = len(V); der = np.bincount(E.ravel(), minlength=n)[:, None]; der = np.maximum(der, 1)
    for _ in range(tur):
        for l in (lam, geri):
            t = np.stack([np.bincount(E[:, 0], V[E[:, 1], i], n) + np.bincount(E[:, 1], V[E[:, 0], i], n) for i in range(3)], 1); V = V + l * (t / der - V)
    return V


def yay(W, F, tur):
    """Köşe değerlerini ağ üzerinde yayar (deri ağırlığı, leke yumuşatma)"""
    E = _kenar(F); n = len(W); W = W.astype(np.float32); der = 1 + np.bincount(E.ravel(), minlength=n)[:, None]
    for _ in range(tur): W = (W + np.stack([np.bincount(E[:, 0], W[E[:, 1], i], n) + np.bincount(E[:, 1], W[E[:, 0], i], n) for i in range(W.shape[1])], 1)) / der
    return W.astype(np.float32)


# --- hızlı, dizili gürültü (numpy; aynı tohum aynı sonuç)
def gurultu(x, y, z, olc, tohum=0, kat=1):
    """−1..1 arası yumuşak gürültü. x, y, z yayınlanabilir diziler"""
    r = np.random.default_rng(tohum); T = r.random((64, 64, 64), np.float32) * 2 - 1; top, g, tg = 0, 1.0, 0
    for k in range(kat):
        a = []
        for v, kay in zip((x, y, z), (3.1 + 17 * k, 7.7 + 29 * k, 1.3 + 11 * k)): q = v * olc * 2 ** k + kay; i = np.floor(q).astype(int); f = q - i; a.append((i & 63, (i + 1) & 63, f * f * (3 - 2 * f)))
        (x0, x1, fx), (y0, y1, fy), (z0, z1, fz) = a; o = 0
        for X, wx in ((x0, 1 - fx), (x1, fx)):
            for Y, wy in ((y0, 1 - fy), (y1, fy)):
                for Z, wz in ((z0, 1 - fz), (z1, fz)): o = o + T[X, Y, Z] * wx * wy * wz
        top = top + o * g; tg += g; g *= .5
    return top / tg * 1.6
