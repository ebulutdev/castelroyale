# Kule İttifakı — kan: havada kıvrımlı şerit ve damla, yerde leke ve göl, giysi ve çelikte iz. Üç doz: az · orta · tam.
# Zamana göre kapalı biçimde hesaplanır: aynı tohum ve t her zaman aynı kareyi verir (oyunda da sunucusuz aynı görünür).
import bpy, math
import numpy as np
import ag, malzeme as M
from alan import gurultu

DOZ = {     # jet: şerit sayısı, omur: şeridin ömrü (sn), kal: kalınlık (m), hiz: çıkış hızı, sure: akma süresi, patlama: darbe anındaki yay sayısı, damla, sis (ince damla), giysi: kan yarıçapı (m), celik: kılıçta iz
    'az': dict(jet=3, omur=.10, kal=.0020, hiz=.95, sure=.45, patlama=3, damla=60, sis=0, giysi=.11, celik=.35, gol=.10),
    'orta': dict(jet=12, omur=.22, kal=.0027, hiz=1.6, sure=.95, patlama=16, damla=420, sis=500, giysi=.22, celik=.62, gol=.20),
    'tam': dict(jet=26, omur=.32, kal=.0034, hiz=2.2, sure=1.35, patlama=40, damla=1300, sis=2200, giysi=.36, celik=.90, gol=.34)}
G = np.array([0, 0, -9.81])


def _top(n=1):
    import bmesh
    bm = bmesh.new(); bmesh.ops.create_icosphere(bm, subdivisions=n, radius=1); V = np.array([v.co[:] for v in bm.verts]); F = np.array([[v.index for v in f.verts] for f in bm.faces]); bm.free(); return V, F


class Kan:
    def __init__(s, doz, boyun, yon, t0=0.0, tohum=3, zemin=0.0):
        """boyun(t) → (merkez, eksen); yon: kılıcın gittiği yön"""
        s.d = DOZ[doz]; s.boyun, s.t0, s.zemin = boyun, t0, zemin; s.yon = np.array(yon, float) / np.linalg.norm(yon); r = s.r = np.random.default_rng(tohum); d = s.d; s.jet = []
        s.iz = [boyun(t) for t in np.linspace(t0, t0 + 2.0, 201)]; s.C = np.array([a for a, _ in s.iz]); s.E = np.array([b for _, b in s.iz])
        for j in range(d['patlama']): s.jet.append(dict(tip='yay', bas=.030 * r.random() ** 2, son=.036 + .050 * r.random(), hiz=d['hiz'] * (1.0 + 1.1 * r.random()), kal=d['kal'] * (.7 + .7 * r.random()), omur=.55, y=s.yon * (.55 + .6 * r.random()) + np.array([0, .9 * (r.random() - .5), .35 + .8 * r.random()]), f=r.random(3) * 50, ac=r.random() * 6.28))
        for j in range(d['jet']): b = .015 + .10 * r.random() + (.16 * (j % 3)); s.jet.append(dict(tip='jet', bas=b, son=min(d['sure'], b + d['sure'] * (.45 + .55 * r.random())), hiz=d['hiz'] * (.65 + .5 * r.random()), kal=d['kal'] * (.75 + .6 * r.random()), omur=d['omur'] * (.7 + .6 * r.random()), eg=.16 + .42 * r.random(), f=r.random(3) * 50, ac=6.28 * j / d['jet'] + r.random()))
        n = d['damla'] + d['sis']; s.n = n
        if n:
            q = r.integers(0, len(s.jet), n); J = [s.jet[i] for i in q]; te = np.array([a['bas'] + (a['son'] - a['bas']) * r.random() for a in J]); p, v = np.empty((n, 3)), np.empty((n, 3))
            for i in np.unique(q): m = q == i; p[m], v[m] = s._cik(s.jet[i], te[m])
            v = v * r.uniform(.55, 1.25, (n, 1)) + r.normal(size=(n, 3)) * np.where(np.arange(n) < d['damla'], .34, .85)[:, None] * d['hiz'] * .45; s.te, s.p, s.v = te, p, v; s.rr = np.where(np.arange(n) < d['damla'], r.lognormal(math.log(.0024), .48, n), r.uniform(.0006, .0013, n)); s.top = [_top(2 if n < 300 else 1), _top(1)]
        s._lekeler()

    def _bak(s, te): u = np.clip(te / .01, 0, 199.999); i = u.astype(int); f = (u - i)[:, None]; return s.C[i] * (1 - f) + s.C[i + 1] * f, s.E[i] * (1 - f) + s.E[i + 1] * f

    def _cik(s, j, te):
        """te anında çıkan kanın yeri ve hızı"""
        c, e = s._bak(te); dal = np.stack([gurultu(te * 9 + j['f'][0], te * 0 + 1.3, te * 0 + k, 1, 7 + k, 2) for k in range(3)], 1)
        if j['tip'] == 'yay': v = (j['y'] / np.linalg.norm(j['y']) + dal * .22) * (j['hiz'] * (1.25 - (te - j['bas']) / max(1e-3, j['son'] - j['bas']) * .75))[:, None]; return c + e * .004 + np.array([math.cos(j['ac']), math.sin(j['ac']), 0]) * .024, v
        a = np.cross(e, [0, 1, .1]); a /= np.linalg.norm(a, axis=1)[:, None]; b = np.cross(e, a); w = j['ac'] + .5 * dal[:, 0]; yan = a * np.cos(w)[:, None] + b * np.sin(w)[:, None]
        nab = .62 + .38 * np.cos((te - .05) * 2 * math.pi / .40); return c + yan * .020 + e * .003, (e + yan * j['eg'] + dal * .20) * (j['hiz'] * nab * np.exp(-te / 1.1))[:, None]

    def serit(s, t, N=260, K=7):
        """Şeritler → V, F, hız"""
        V, F, H, o = [], [], [], 0; t = t - s.t0; w = np.arange(K) / K * 2 * math.pi
        for j in s.jet:
            a, b = max(j['bas'], t - j['omur']), min(j['son'], t)
            if b - a < .004: continue
            te = np.linspace(a, b, N); p, v = s._cik(j, te); yas = t - te; P = p + v * yas[:, None] + .5 * G * (yas ** 2)[:, None]; dal = np.stack([gurultu(te * 38 + j['f'][1], te * 0 + k, te * 0, 1, 17 + k, 2) for k in range(3)], 1); P = P + dal * (.022 * np.clip(yas / .10, 0, 1.8))[:, None]; Hz = v + G * yas[:, None]
            ger = 1 / np.sqrt(1 + yas * 9); kop = gurultu(te * 210 + j['f'][2], te * 0, te * 0 + 5, 1, 23, 2); kopus = np.clip((yas - .012) / .055, 0, 1); ince = np.clip(1.05 - .35 * yas / j['omur'] - .55 * kopus + (.45 + 2.1 * kopus) * kop, 0, 1.7); uc = np.clip(np.minimum(te - a, b - te) / (.10 * (b - a) + 1e-6), 0, 1) ** .5; R = j['kal'] * ger * ince ** .8 * uc; R = np.where((P[:, 2] < s.zemin + .002) | (R < j['kal'] * .10), 0, R)
            T = np.gradient(P, axis=0); T /= np.linalg.norm(T, axis=1)[:, None] + 1e-9; A = np.cross(T, [.3, .2, 1]); A /= np.linalg.norm(A, axis=1)[:, None] + 1e-9; B = np.cross(T, A); yas_ = 1 + .55 * gurultu(te * 24, te * 0, te * 0 + 9, 1, 29, 1)          # yassı, burulan şerit
            hal = P[:, None] + A[:, None] * (np.cos(w)[None] * (R * yas_)[:, None])[..., None] + B[:, None] * (np.sin(w)[None] * (R / np.maximum(yas_, .5))[:, None])[..., None]; dolu = (R[:-1] > 0) & (R[1:] > 0) | ((R[:-1] > 0) ^ (R[1:] > 0))
            i, k = np.nonzero(np.repeat(dolu[:, None], K, 1)); k2 = (k + 1) % K; V.append(hal.reshape(-1, 3)); H.append(np.repeat(Hz, K, 0)); F.append(np.stack([o + i * K + k, o + i * K + k2, o + (i + 1) * K + k2, o + (i + 1) * K + k], 1)); o += N * K
        return (np.vstack(V), np.vstack(F), np.vstack(H)) if V else None

    def damla(s, t):
        if not s.n: return None
        t = t - s.t0; a = t - s.te; P = s.p + s.v * a[:, None] + .5 * G * (a ** 2)[:, None]; h = s.v + G * a[:, None]; m = (a > .004) & (P[:, 2] > s.zemin + .002) & (P[:, 0] > -1.56); V, F, H, o = [], [], [], 0
        for b, (T, f) in ((True, s.top[0]), (False, s.top[1])):
            i = np.nonzero(m & ((s.rr > .0014) == b))[0]
            if not len(i): continue
            hz = np.linalg.norm(h[i], axis=1); u = h[i] / hz[:, None]; q = T[None] * (s.rr[i] / (1 + hz * .10) ** .5)[:, None, None]; q = q + u[:, None] * ((q * u[:, None]).sum(2) * (hz * .32)[:, None])[..., None]; V.append((P[i][:, None] + q).reshape(-1, 3)); H.append(np.repeat(h[i], len(T), 0)); F.append((f[None] + (o + np.arange(len(i)) * len(T))[:, None, None]).reshape(-1, 3)); o += len(i) * len(T)
        return (np.vstack(V), np.vstack(F), np.vstack(H)) if V else None

    def _lekeler(s):
        """Yere düşen her damla ve şerit parçası: an, yer, yarıçap, hız yönü, kenar biçimi"""
        r = s.r; P, V, T, R = [], [], [], []
        if s.n: m = s.rr >= .0008; P.append(s.p[m]); V.append(s.v[m]); T.append(s.te[m]); R.append(s.rr[m] * (2.4 + 2.6 * r.random(m.sum())))
        for j in s.jet: te = np.arange(j['bas'], j['son'], .016); p, v = s._cik(j, te); P.append(p); V.append(v); T.append(te); R.append(j['kal'] * (2.2 + 3.2 * r.random(len(te))))
        P, V, T, R = map(np.concatenate, (P, V, T, R)); q = (V[:, 2] + np.sqrt(np.maximum(0, V[:, 2] ** 2 + 2 * 9.81 * (P[:, 2] - s.zemin)))) / 9.81; Y = P + V * q[:, None]; m = Y[:, 0] > -1.54
        k = r.random((len(T), 18)); k = .25 * np.roll(k, 1, 1) + .5 * k + .25 * np.roll(k, -1, 1); s.L = dict(an=(T + q)[m], yer=Y[m, :2], R=R[m], y=V[m, :2], kr=k[m])

    def leke(s, t, gol=None):
        """Yer lekeleri; gol=(x, y, yarıçap) altta toplanan göl"""
        t = t - s.t0; L = s.L; m = np.nonzero(L['an'] < t)[0]; n = 18; w = np.arange(n) / n * 2 * math.pi; cem = np.stack([np.cos(w), np.sin(w)], 1)
        X, R, U, O, Z = L['yer'][m], (L['R'][m] * np.minimum(1, .4 + (t - L['an'][m]) * 14))[:, None] * (.80 + .38 * L['kr'][m]), L['y'][m], None, s.zemin + .0010 + (m % 40) * 2e-5
        h = np.linalg.norm(U, axis=1); O = 1 + np.minimum(.9, h * .3); U = U / (h + 1e-6)[:, None]
        if gol and gol[2] > .004:
            k = np.arange(14); a = k * 2.399; q = gol[2] * (k / 14) ** .5 * .72; X = np.r_[X, np.stack([gol[0] + np.cos(a) * q, gol[1] + np.sin(a) * q * .8], 1)]; R = np.r_[R, gol[2] * (.42 + .20 * L['kr'][k % len(L['kr'])])]; U = np.r_[U, np.tile([1.0, 0], (14, 1))]; O = np.r_[O, np.ones(14)]; Z = np.r_[Z, s.zemin + .0020 + k * 3e-5]
        N = len(X)
        if not N: return None
        V = np.empty((N, 2 * n + 1, 3)); kal = np.minimum(1, R.max(1) / .02)
        for b, c, y in ((0, 1.0, 0), (n, .90, .0009)): q = cem[None] * (R * c)[..., None]; q = q + U[:, None] * ((q * U[:, None]).sum(2) * (O - 1)[:, None])[..., None]; V[:, b:b + n, :2] = X[:, None] + q; V[:, b:b + n, 2] = (Z + y * kal)[:, None]
        V[:, -1, :2] = X; V[:, -1, 2] = Z + .0014 * kal; i = np.arange(n); i2 = (i + 1) % n; F = np.r_[np.stack([i, i2, n + i2], 1), np.stack([i, n + i2, n + i], 1), np.stack([n + i, n + i2, np.full(n, 2 * n)], 1)]
        return V.reshape(-1, 3), (F[None] + (np.arange(N) * (2 * n + 1))[:, None, None]).reshape(-1, 3), None


def nesne(ad, veri, kol, hiz=1.0, kuru=0.0):
    """Ağı kur ya da yenile. hiz: çekim hızı (yavaş çekimde hareket bulanıklığı da yavaşlar)"""
    e = bpy.data.objects.get(ad)
    if e: m = e.data; bpy.data.objects.remove(e); bpy.data.meshes.remove(m)
    if veri is None: return None
    V, F, H = veri; me = bpy.data.meshes.new(ad); k = F.shape[1]; me.vertices.add(len(V)); me.vertices.foreach_set('co', V.astype(np.float32).ravel()); me.loops.add(F.size); me.loops.foreach_set('vertex_index', F.astype(np.int32).ravel()); me.polygons.add(len(F)); me.polygons.foreach_set('loop_start', np.arange(len(F), dtype=np.int32) * k); me.update(calc_edges=True); me.shade_smooth(); o = bpy.data.objects.new(ad, me); kol.objects.link(o)
    if H is not None: o.data.attributes.new('velocity', 'FLOAT_VECTOR', 'POINT').data.foreach_set('vector', (H * hiz).astype(np.float32).ravel())
    o.data.attributes.new('yer', 'FLOAT_VECTOR', 'POINT').data.foreach_set('vector', np.asarray(V, np.float32).ravel()); M.giydir(o, 'kan', kan_kuru=kuru); o['iki_yuz'] = 1; return o
