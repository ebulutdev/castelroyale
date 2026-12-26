# Yetenek nesneleri → client/assets/fp/vfx_props.kfp:  blender -b -P art/fp/export_ability_props.py
#
# Ağlar: rock0-2 (kırık taş), spear (fırlatılan mızrak), banner (dikilen sancak). Üç boyutlu istemci ekseni: X sağ, Y yukarı, Z öne; metre.
# <ad>.pos f4×3 · .nrm i1×3 · .col u1×4 (sRGB; a = rüzgâr payı: direkte 1, kumaşın ucunda 255, kumaş olmayan yerde 0)
# <ad>.ext u1×4 (metal, pürüz, takım: 255 kumaş · 130 kumaşın işlemesi · 0 öteki, 0) · <ad>.idx u2
#   rock   merkez başlangıçta, en uzun boyu 1 m: örnek ölçüsüyle çarpılır
#   spear  uç başlangıçta, sap +Y'ye uzanır
#   banner direğin yere değdiği yer başlangıçta (0,2 m'si toprakta); kumaş +X'e uçar, Z yönünde sallanır.
#          Kumaş tek kattır: DoubleSide ister. Rengi nötr gridir, takım rengiyle çarpılır.
import os, sys, math
HERE = os.path.dirname(os.path.abspath(__file__))
exec(compile(open(os.path.join(HERE, 'common.py'), encoding='utf-8').read(), os.path.join(HERE, 'common.py'), 'exec'))

AHSAP, DERI, CELIK, AGIZ, ALTIN, KUMAS = (112, 74, 42), (62, 38, 24), (150, 156, 166), (206, 212, 222), (196, 150, 62), (182, 179, 172)


class Ag:
    def __init__(self):
        self.P, self.N, self.C, self.X, self.I = [], [], [], [], []

    def ekle(self, P, N, I, renk, metal=0.0, puruz=0.8, takim=0, ruzgar=None):
        b, n = sum(len(p) for p in self.P), len(P)
        P, N = np.asarray(P, float), np.asarray(N, float)
        N = N / np.maximum(1e-9, np.linalg.norm(N, axis=1, keepdims=True))
        R = np.broadcast_to(np.asarray(renk, float), (n, 3))
        self.P.append(P); self.N.append(N); self.C.append(np.c_[R, np.zeros(n) if ruzgar is None else 1 + np.asarray(ruzgar) * 254])
        self.X.append(np.c_[np.full(n, metal * 255), np.full(n, puruz * 255), np.full(n, takim), np.zeros(n)])
        self.I.append(np.asarray(I, int).reshape(-1, 3) + b)

    def donel(self, prof, n, eksen, renk, metal=0.0, puruz=0.8, sert=False):
        """Eksen etrafında döndürülmüş yüzey. prof: [(yarıçap, eksen konumu)] konum artan sırada"""
        o = {'y': (2, 0, 1), 'z': (0, 1, 2)}[eksen]                  # yerel (a, b, eksen) → x, y, z yerleri
        def yerles(a, b, h):
            q = np.zeros((len(a), 3)); q[:, o[0]], q[:, o[1]], q[:, o[2]] = a, b, h
            return q
        for (r0, h0), (r1, h1) in zip(prof[:-1], prof[1:]):
            t = np.arange(n + 1) / n * 2 * math.pi; c, s = np.cos(t), np.sin(t); e = (r0 - r1) / (h1 - h0 + 1e-9)
            tek = r1 < 1e-5; dip = r0 < 1e-5
            P = np.r_[yerles(c * r0, s * r0, np.full(n + 1, h0)), yerles(c * r1, s * r1, np.full(n + 1, h1))]
            N = np.r_[yerles(c, s, np.full(n + 1, e))] ; N = np.r_[N, N]
            I = []
            for i in range(n):
                if not dip: I.append((i, i + 1, n + 1 + i + 1))
                if not tek: I.append((i, n + 1 + i + 1, n + 1 + i))
            self.ekle(P, N, I, renk, metal, puruz)

    def yaz(self, pk, ad, **ek):
        P, N, C, X, I = (np.concatenate(a) for a in (self.P, self.N, self.C, self.X, self.I))
        # aynı köşeleri birleştir, alanı sıfır üçgeni at
        k = np.concatenate([np.round(P * 8192), np.round(N * 127), np.round(C), np.round(X)], 1).astype(np.int32)
        _, ilk, ters = np.unique(k, axis=0, return_index=True, return_inverse=True)
        I = ters.ravel()[I]; P, N, C, X = P[ilk], N[ilk], C[ilk], X[ilk]
        al = np.linalg.norm(np.cross(P[I[:, 1]] - P[I[:, 0]], P[I[:, 2]] - P[I[:, 0]]), axis=1); I = I[al > 1e-9]
        # yüz yönü normalle aynı olmalı
        yon = np.einsum('ij,ij->i', np.cross(P[I[:, 1]] - P[I[:, 0]], P[I[:, 2]] - P[I[:, 0]]), N[I].sum(1))
        I[yon < 0] = I[yon < 0][:, ::-1]
        pk.put(ad + '.pos', P.astype(np.float32)); pk.put(ad + '.nrm', np.round(N * 127).astype(np.int8))
        pk.put(ad + '.col', np.clip(np.round(C), 0, 255).astype(np.uint8)); pk.put(ad + '.ext', np.clip(np.round(X), 0, 255).astype(np.uint8))
        pk.put(ad + '.idx', I.astype(np.uint16))
        pk.meta['parts'][ad] = {'verts': len(P), 'tris': len(I), 'min': np.round(P.min(0), 3).tolist(), 'max': np.round(P.max(0), 3).tolist(), **ek}
        print('[vfx]', ad, pk.meta['parts'][ad])


def tas(tohum, olcu, kesik, puruz):
    """Kırık taş ya da toprak kesek: düzlemlerle yontulup gürültüyle pürüzlendirilmiş gövde. Keskin kırıklar sert, yüzler yumuşak
    gölgelenir. kesik: düzlem sayısı, puruz: yüzey girintisi (m). Renk yalnız açık-koyudur: çukur koyu, tümsek açık"""
    from mathutils import noise
    rng = np.random.default_rng(tohum); bm = bmesh.new(); bmesh.ops.create_icosphere(bm, subdivisions=3, radius=0.5)
    V = np.array([v.co for v in bm.verts]); bm.verts.index_update(); F = np.array([[v.index for v in f.verts] for f in bm.faces]); bm.free()
    for i in range(kesik):
        n = rng.normal(size=3); n /= np.linalg.norm(n); c = rng.uniform(0.27, 0.44); d = V @ n - c; V -= np.outer(np.clip(d, 0, None) * 0.94, n)
    B = V / np.maximum(1e-6, np.linalg.norm(V, axis=1, keepdims=True)); ote = Vector(rng.uniform(-50, 50, 3))
    iri = np.array([noise.fractal(Vector(q) * 3.2 + ote, 1.0, 2.0, 4) for q in V]); ince = np.array([noise.noise(Vector(q) * 11 + ote) for q in V])
    V = V + B * (iri * puruz + ince * puruz * 0.45)[:, None]
    V *= np.array(olcu); V -= (V.max(0) + V.min(0)) / 2; V /= (V.max(0) - V.min(0)).max()
    P = V[F]; N = np.cross(P[:, 1] - P[:, 0], P[:, 2] - P[:, 0]); al = np.linalg.norm(N, axis=1, keepdims=True); N /= np.maximum(al, 1e-9)
    kom = [[] for _ in V]
    for i, f in enumerate(F):
        for v in f: kom[v].append(i)
    koyu = np.clip(0.95 + iri * 0.55 + ince * 0.35, 0.45, 1.5)
    a = Ag()
    for i, f in enumerate(F):
        nn = []
        for v in f:
            j = [q for q in kom[v] if N[q] @ N[i] > 0.86]             # ~30 dereceden keskin kenar sert kalır
            nn.append((N[j] * al[j]).sum(0))
        a.ekle(P[i], nn, [(0, 1, 2)], np.clip(np.array((122, 112, 100)) * koyu[f][:, None], 0, 255), 0.0, 0.94)
    return a


def mizrak():
    a = Ag(); Z = 1.30                                               # uç
    a.donel([(0.012, -1.10), (0.026, -1.06), (0.017, -1.00)], 6, 'z', CELIK, 0.9, 0.35)
    a.donel([(0.017, -1.00), (0.022, -0.10)], 6, 'z', AHSAP, 0.0, 0.7)
    a.donel([(0.026, -0.10), (0.026, 0.16)], 6, 'z', DERI, 0.0, 0.75)
    a.donel([(0.022, 0.16), (0.018, 0.86)], 6, 'z', AHSAP, 0.0, 0.7)
    for z in (-0.12, 0.16):
        a.donel([(0.021, z - 0.012), (0.032, z), (0.021, z + 0.012)], 6, 'z', ALTIN, 0.95, 0.35)
    a.donel([(0.021, 0.84), (0.034, 0.862), (0.021, 0.885)], 6, 'z', ALTIN, 0.95, 0.35)
    a.donel([(0.024, 0.88), (0.015, 0.99)], 6, 'z', CELIK, 0.9, 0.35)
    # yaprak ağız: elmas kesit, düz yüzler
    es = [(0.016, 0.011, 0.975), (0.062, 0.014, 1.07), (0.050, 0.011, 1.15), (0.0, 0.0, Z)]
    hal = lambda w, t, z: np.array([(w, 0, z), (0, t, z), (-w, 0, z), (0, -t, z)], float)
    for e0, e1 in zip(es[:-1], es[1:]):
        A, B = hal(*e0), hal(*e1)
        for i in range(4):
            j = (i + 1) % 4; p = np.array([A[i], A[j], B[j], B[i]]); m = np.cross(A[j] - A[i], B[i] - A[i])
            if m @ np.array([p[:, 0].mean(), p[:, 1].mean(), 0]) < 0: m = -m
            a.ekle(p, [m] * 4, [(0, 1, 2), (0, 2, 3)], AGIZ, 0.92, 0.25)
    # iki yan kanat
    for s in (-1, 1):
        p = np.array([(s * 0.013, 0, 0.925), (s * 0.070, 0, 0.965), (s * 0.013, 0, 0.962)])
        for y in (-1, 1):
            a.ekle(p + (0, y * 0.004, 0), [(0, y, 0)] * 3, [(0, 1, 2)], ALTIN, 0.95, 0.35)
    # başlangıç uçta, sap yukarı: (x, y, z) → (x, uç − z, y)
    a.P = [np.c_[p[:, 0], Z - p[:, 2], p[:, 1]] for p in a.P]; a.N = [np.c_[n[:, 0], -n[:, 2], n[:, 1]] for n in a.N]
    return a, 2.40


def sancak():
    a = Ag(); T = 2.62
    a.donel([(0.012, -0.20), (0.030, -0.02), (0.028, 1.30), (0.022, T)], 6, 'y', AHSAP, 0.0, 0.7)
    for y in (1.36, T - 0.02):
        a.donel([(0.024, y - 0.02), (0.044, y), (0.024, y + 0.02)], 6, 'y', ALTIN, 0.95, 0.35)
    a.donel([(0.018, T), (0.050, T + 0.05), (0.040, T + 0.09), (0.014, T + 0.13), (0.026, T + 0.17), (0.0, T + 0.31)], 6, 'y', ALTIN, 0.95, 0.3)
    # kumaş: 16×7 göz, kırlangıç kuyruk, kenarda altın şerit, ortada haç. Dinlenirken hafif dalgalı.
    nx, ny, en, boy, ust = 16, 8, 1.25, 1.02, T - 0.09
    us = np.r_[0, np.linspace(0.04, 1, nx)]; vs = np.r_[0, np.linspace(0.075, 0.925, ny - 2), 1]
    def nokta(u, v):
        s = abs(v * 2 - 1)
        x = 0.026 + en * u * (1 - 0.34 * (1 - s) * u ** 3)
        y = ust - boy * v * (1 - 0.10 * u) - 0.05 * boy * u - 0.05 * u * u
        z = 0.055 * u * math.sin(u * 7.5 + v * 1.1) + 0.02 * u * math.sin(v * 6)
        return np.array([x, y, z])
    def nor(u, v):
        e = 0.004; U = nokta(min(1, u + e), v) - nokta(max(0, u - e), v); W = nokta(u, min(1, v + e)) - nokta(u, max(0, v - e)); n = np.cross(W, U); return n / np.linalg.norm(n)
    nv = len(vs) - 1; nu = len(us) - 1
    tur = lambda i, j: 1 if j in (0, nv - 1) else 2 if (j == nv // 2 and 4 <= i <= 9) or (i in (6, 7) and 2 <= j <= nv - 3) else 0
    for q, renk in ((0, KUMAS), (1, ALTIN), (2, ALTIN)):
        P, N, W, I, C = [], [], [], [], []
        for i in range(nu):
            for j in range(nv):
                if tur(i, j) != q:
                    continue
                b = len(P)
                for u, v in ((us[i], vs[j]), (us[i], vs[j + 1]), (us[i + 1], vs[j + 1]), (us[i + 1], vs[j])):
                    P.append(nokta(u, v)); N.append(nor(u, v)); W.append(u ** 1.15)
                    C.append(np.array(renk) * (0.86 + 0.14 * math.cos(u * 7.5 + v * 1.1)))
                I += [(b, b + 1, b + 2), (b, b + 2, b + 3)]
        a.ekle(P, N, I, C, 0.35 if q == 1 else 0.0, 0.5 if q == 1 else 0.88, 130 if q else 255, W)
    return a, T


pk = Pack(); pk.meta = {'parts': {}, 'eksen': 'x sağ, y yukarı, z öne; metre'}
# 0 köşeli kaya, 1 yassı kaya, 2 toprak kesek
for i, (t, o, k, q) in enumerate(((3, (1.0, 0.78, 0.86), 9, 0.075), (11, (1.0, 0.52, 0.72), 11, 0.060), (29, (0.90, 0.80, 1.0), 4, 0.190))):
    tas(t, o, k, q).yaz(pk, f'rock{i}')
m, uc = mizrak(); m.yaz(pk, 'spear', len=uc)
s, t = sancak(); s.yaz(pk, 'banner', pole=t)
SINIR = {'rock0': 320, 'rock1': 320, 'rock2': 320, 'spear': 200, 'banner': 500}
for k, v in SINIR.items():
    assert pk.meta['parts'][k]['tris'] <= v, (k, pk.meta['parts'][k]['tris'])
pk.save('vfx_props.kfp')
