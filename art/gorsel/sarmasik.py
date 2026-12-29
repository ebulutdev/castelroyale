# Kule İttifakı — sarmaşık, kök, asma ve duvar gülü. Hepsi gerçek geometri; orgu.Yapi içine yazar, kuşbakışı ve komutan gözü aynı bitkiyi çizer.
#
#   import sarmasik as S
#   S.sarmasik(Y, [(1.1, .2), (-.95, -1.28)], kaplama=.32, yas=1.0)      bina bittikten SONRA çağrılır: duvarı Y'nin kendi taşlarından okur
#   S.kok(Y, x, y, yon) · S.asma(Y, yol) · S.gul(Y, x, y)
#
# Nasıl büyür: duvarın dıştan görünen yüzü nokta ağına çevrilir (BVH), pencere, kapı, bayrak, çatı ve meşale çevresi kapatılır. Bitki tohumdan başlayıp
# bu ağda en kolay yoldan yayılır: yukarı kolay, aşağı zor, gürültü yer yer hızlandırır. İstenen paya ulaşınca durur. Kökten uca giden yollar gövdeyi,
# varış sırası yaşı verir: dipte kalın gövde ve koyu iri yaprak, uçta ince dal ve açık küçük yaprak. Üs seviyeler alttakinin devamıdır (tohum aynıysa).
# Sade gövde (Q.SADE): kalın dallar + iki üçgenlik yaprak kartları ('sarmasik' türü). Kartlar dokuda ortak küçük resimleri paylaşır, ince ayrıntı duvarın dokusuna pişer (fp_yapi.py).
import math, heapq
import numpy as np
import malzeme as M
import orgu as Q
from alan import gurultu

YAPRAK, GOVDE, DAL, CICEK = 'sarmasik', 'ahsap_kok', 'ahsap_dal', 'sarmasik_c'          # GOVDE: komutan gözünde kendi ağı olan kalın gövde, DAL: yalnız duvarın dokusuna pişen ince dal
KART = ('sarmasik_k0', 'sarmasik_k1', 'sarmasik_k2', 'sarmasik_k3', 'sarmasik_k4', 'sarmasik_k5')          # yaşlı, orta, genç yaprak · krem, pembe, kırmızı çiçek
TON = [(.044, .122, .018), (.108, .232, .034), (.225, .365, .068)]; TON_KUS = [(.066, .172, .028), (.128, .272, .042), (.225, .365, .068)]                                          # yaşlı, orta, genç: oyunun otuyla aynı aile (orgu._ot)
DOLGU = .15                                      # kuşbakışında gölgedeki yaprağın kendi renginde dolgu ışığı: duvarın ışığı değişmez
RENK = {'krem': .12, 'pembe': .50, 'kirmizi': .88}                                                         # çiçek: 'iki' sayısı rengi seçer


# ================================================================ malzemeler
def _yaprak_mal():
    """Üç tonlu, orta damarı belirgin, hafif parlak yaprak. on: yaş (0 eski, 1 genç) · iki: yapraktan yaprağa fark · leke: ışığa açıklık"""
    b = M.Dugum('KI_sarmasik'); on, iki, leke, z, yan, _ = Q._oz(b); u, v = b.uv(); au = b.h('ABSOLUTE', u)
    ton = TON if Q.SADE else TON_KUS; c = b.renk(b.ara(on, .0, .5), ton[0], ton[1]); c = b.renk(b.ara(on, .5, 1.0), c, ton[2]); c = b.acik(c, b.sayi(iki, .78, 1.22)); c = b.renk(b.carp(b.ara(iki, .955, .995), .55), c, (.210, .190, .040))
    yan_ = b.h('ABSOLUTE', b.cikar(b.h('FRACT', b.cikar(b.carp(v, 4.2), b.carp(au, 3.4))), .5)); d = b.en(b.ara(au, .018, .060, 1, 0), b.carp(b.ara(yan_, .03, .11, 1, 0), .5)); c = b.renk(b.carp(d, .42), c, (.230, .330, .095))
    c = b.acik(c, b.sayi(leke, .70 if Q.SADE else .86, 1.14)); b.bsdf('Base Color', c); b.bsdf('Emission Color', c); b.bsdf('Emission Strength', 0.0 if Q.SADE else DOLGU); b.bsdf('Roughness', .50); b.bsdf('Specular IOR Level', .30)
    t = b.n('ShaderNodeBsdfTranslucent'); b.koy(t.inputs[0], c); q = b.n('ShaderNodeMixShader'); q.inputs[0].default_value = .22; b.nt.links.new(b.bs.outputs[0], q.inputs[1]); b.nt.links.new(t.outputs[0], q.inputs[2]); b.nt.links.new(q.outputs[0], b.cik.inputs['Surface']); return b.m


def _cicek_mal():
    """on: göbekten (0) taç yaprağın ucuna (1) · iki: renk (krem, pembe, kırmızı)"""
    b = M.Dugum('KI_sarmasik_cicek'); on, iki, leke, z, yan, _ = Q._oz(b)
    c = b.renk(b.ara(iki, .32, .34), (.780, .700, .540), (.720, .300, .270)); c = b.renk(b.ara(iki, .66, .68), c, (.430, .022, .020)); c = b.renk(b.ara(iki, .93, .94), c, (.090, .014, .030)); c = b.acik(c, b.sayi(on, .62, 1.12)); c = b.renk(b.ara(on, .10, .30, 1, 0), c, (.560, .330, .040)); c = b.acik(c, b.sayi(leke, .70, 1.10))
    b.bsdf('Base Color', c); b.bsdf('Roughness', .62); b.bsdf('Specular IOR Level', .25); return b.m


Q.MAL[YAPRAK] = _yaprak_mal
Q.MAL[CICEK] = _cicek_mal
Q.MAL[GOVDE] = Q.MAL[DAL] = lambda: Q._ahsap((.255, .185, .120), 'kok', Q.ISLAK)


# ================================================================ yaprak ve çiçek
def _birim(a): return a / np.maximum(np.linalg.norm(a, axis=-1, keepdims=True), 1e-9)


_YL = np.array([(0, 0, 0), (0, .46, -.03), (0, 1, -.15), (.30, -.12, .02), (.50, .24, .10), (.25, .50, .05), (-.30, -.12, .02), (-.50, .24, .10), (-.25, .50, .05)], float)
_YF = np.array([[0, 4, 5, 1], [0, 3, 4, 4], [1, 5, 2, 2], [0, 1, 8, 7], [0, 7, 6, 6], [1, 2, 8, 8]])
# kartlar: dört uçlu yaprak öbeği (altı üçgen, içinde yedi yaprağın resmi) ve çiçek (dört üçgen)
_OL = np.array([(0, 1.0, -.10), (.24, .50, .05), (.66, .44, -.06), (.27, .06, .05), (.05, -.38, -.05), (-.25, .04, .05), (-.63, .38, -.06), (-.23, .52, .05)], float); _OF = np.array([[1, 0, 7], [3, 2, 1], [5, 4, 3], [7, 6, 5], [1, 7, 5], [1, 5, 3]])
_CL = np.array([(.50 * math.sin(a), .48 - .50 * math.cos(a), .03 * (i % 2)) for i, a in enumerate(np.arange(6) * math.pi / 3)], float); _CF = np.array([[0, 1, 2], [2, 3, 4], [4, 5, 0], [0, 2, 4]]); SEKIL = lambda t: (_OL, _OF) if t < 3 else (_CL, _CF)


def _cerceve(N, T):
    """Yaprak düzlemi: N yüzün baktığı yön, T ucun yönü → (sağ, uç, dışarı)"""
    N = _birim(N); T = _birim(T - N * (T * N).sum(-1, keepdims=True)); return np.cross(T, N), T, N


def _yaprak(Y, C, N, T, s, on, iki, leke, en=1.0):
    """Beş loplu sarmaşık yaprakları (toplu). C: sapın ucu"""
    m = len(C)
    if not m: return
    X, T, N = _cerceve(N, T); s = np.broadcast_to(np.asarray(s, float), (m,))[:, None, None]; L = _YL[None] * [1, 1, 1]; V = C[:, None] + s * (X[:, None] * (L[..., :1] * np.reshape(en, (-1, 1, 1))) + T[:, None] * L[..., 1:2] + N[:, None] * L[..., 2:]); k = lambda a: np.repeat(np.broadcast_to(a, (m,)), 9)
    Y.ekle(YAPRAK, V.reshape(-1, 3), (_YF[None] + (np.arange(m) * 9)[:, None, None]).reshape(-1, 4), V.reshape(-1, 3), k(on), k(iki), k(leke), uv=np.tile(_YL[:, :2], (m, 1)) / Q.O, dus=False)


def _kart(Y, C, N, T, s, tur):
    """Komutan gözünün yaprak öbeği ya da çiçeği. tur: 0-2 yaprak tonu, 3-5 çiçek rengi"""
    if Y.D is None or not len(C): return
    X, T, N = _cerceve(N, T); s = np.broadcast_to(np.asarray(s, float), (len(C),))[:, None, None]; tur = np.broadcast_to(tur, (len(C),))
    for t in np.unique(tur): k = tur == t; L, F = SEKIL(t); L = L[None]; V = C[k][:, None] + s[k] * (X[k][:, None] * L[..., :1] + T[k][:, None] * L[..., 1:2] + N[k][:, None] * L[..., 2:]); n = V.shape[1]; Y.dus(KART[int(t)], V.reshape(-1, 3), (F[None] + (np.arange(len(V)) * n)[:, None, None]).reshape(-1, 3), 'sarmasik')


def _cicek(Y, C, N, r, renk, kat=1, on=None):
    """Beş taç yapraklı çiçek; kat 2-3: gül. renk: RENK anahtarı ya da 0..1 dizi"""
    m = len(C)
    if not m: return
    g = Y.r; T = _birim(np.cross(N, g.normal(size=(m, 3)))); X, T, N = _cerceve(N, T); r = np.broadcast_to(np.asarray(r, float), (m,)); iki = np.broadcast_to(RENK[renk] if isinstance(renk, str) else renk, (m,))
    for q in range(kat):
        bn = 5; a0 = g.random(m) * 6.283; d = q / max(kat, 1)
        for i in range(bn):
            a = a0 + i * 2 * math.pi / bn; e = _birim(X * np.cos(a)[:, None] + T * np.sin(a)[:, None]); s = np.cross(N, e); R = (r * (1 - .42 * d))[:, None]; y = N * (r * (.10 + .34 * d))[:, None]
            V = np.stack([C + y * .6, C + y + e * R * .62 + s * R * .40, C + y + e * R * 1.0 + N * R * (.14 + .5 * d), C + y + e * R * .62 - s * R * .40], 1); Y.ekle(CICEK, V.reshape(-1, 3), np.arange(m * 4).reshape(-1, 4), V.reshape(-1, 3), np.tile([.0, .7, 1.0, .7], m), np.repeat(iki, 4), np.repeat(.55 + .45 * g.random(m), 4), dus=False)
    if Y.D is not None: t = np.where(iki < .33, 3, np.where(iki < .67, 4, 5)); _kart(Y, C - T * (r * 1.0)[:, None] + N * (r * .30)[:, None], N, T, r * 2.1, t)


def _dal(Y, P, r, n=7, ince=.0125):
    """Gövde ya da dal. ince: bundan ince dal sade gövdeye girmez, yalnız duvarın dokusuna pişer (serbest duran çalıda 0)"""
    D, Y.D = Y.D, None
    try: Q.boru(Y, GOVDE if np.max(r) >= ince else DAL, P, r, n)
    finally: Y.D = D
    if D is None or np.max(r) < ince: return
    P, r = np.asarray(P, float), np.broadcast_to(np.asarray(r, float), (len(P),)); u = max(3, int(np.max(np.flatnonzero(r >= ince * .55))) + 1) if ince else len(P); i = _sadele(P[:u], max(.0045, float(r.max()) * .26)); Q._sade_boru(Y, GOVDE, P[i], r[i], 5 if r.max() > .022 else 4 if r.max() > .010 else 3)


def _sadele(P, tol):
    """Eğrinin tol içinde kalan en az noktası (Douglas-Peucker)"""
    kal, yig = {0, len(P) - 1}, [(0, len(P) - 1)]
    while yig:
        a, b = yig.pop()
        if b - a < 2: continue
        d = P[b] - P[a]; q = P[a + 1:b] - P[a]; t = np.clip(q @ d / max(d @ d, 1e-12), 0, 1); e = np.linalg.norm(q - t[:, None] * d, axis=1); k = int(e.argmax())
        if e[k] > tol: k += a + 1; kal.add(k); yig += [(a, k), (k, b)]
    return sorted(kal)


def _yumusat(P, k=6):
    P = np.array(P, float)
    for _ in range(k): P[1:-1] = P[1:-1] * .4 + (P[:-2] + P[2:]) * .3
    return P


# ================================================================ duvarın yüzeyi
TIRMANIR = ('tas', 'tas2', 'moloz', 'harc', 'siva')
YOKSAY = ('toprak', 'ot', 'yaprak', 'kor', YAPRAK, CICEK, GOVDE, DAL)
ARKA = .45                                                       # komutan gözünde arka yüzün kart payı (ön 1)
ARA = .042                                                       # nokta ağının aralığı (m)


class Yuzey:
    """Binanın dıştan görünen tırmanılabilir yüzü: P noktalar, N yumuşak yönler, komşuluk, kapalı bölge"""

    def __init__(s, Y, malzeme=TIRMANIR, kacin=(), alan=None):
        from mathutils import Vector
        from mathutils.bvhtree import BVHTree
        from mathutils.kdtree import KDTree
        V, F, K, n = [], [], [], 0
        for i, (ad, b) in enumerate(Y.B.items()):
            if ad in YOKSAY: continue
            v = np.concatenate(b['V']); f = np.concatenate(b['F']); f = np.concatenate([f[:, :3], f[:, [0, 2, 3]]]); f = f[(f[:, 0] != f[:, 1]) & (f[:, 1] != f[:, 2]) & (f[:, 0] != f[:, 2])]; V.append(v); F.append(f + n); K.append(np.full(len(f), ad in malzeme)); n += len(v)
        V, F, K = np.concatenate(V).astype(float), np.concatenate(F), np.concatenate(K); s.agac = a = BVHTree.FromPolygons(V.tolist(), F.tolist(), all_triangles=True); s.V = Vector
        lo, hi = V[F[K]].min((0, 1)), V[F[K]].max((0, 1)); c = (lo + hi) / 2; R = float(np.hypot(*(hi - lo)[:2])) / 2 + .15; g = np.random.default_rng(1); P, N, dolu = [], [], set(); ar = ARA * 1.15
        for az, eg in [(i * 15.0, 0.0) for i in range(24)] + [(i * 30.0 + 7, 38.0) for i in range(12)]:          # yatay bakış + komutanın yukarıdan bakışı
            q, e = math.radians(az), math.radians(eg); d = np.array([-math.cos(q) * math.cos(e), -math.sin(q) * math.cos(e), -math.sin(e)]); x = np.array([-math.sin(q), math.cos(q), 0]); y = np.cross(x, d); y *= np.sign(y[2]); d_ = Vector(d); h = (hi[2] - lo[2]) / 2 * math.cos(e) + R * math.sin(e)
            U, W = (t.ravel() for t in np.meshgrid(np.arange(-R, R, ar), np.arange(-h, h, ar))); O = c - d * (R + 6) + x * (U + g.random(len(U)) * ar)[:, None] + y * (W + g.random(len(U)) * ar)[:, None]
            for o in O.tolist():
                p, m, f, _ = a.ray_cast(o, d_)
                if f is None or not K[f] or p.z < .015: continue
                if m.dot(d_) > 0: m = -m
                if m.dot(d_) > -.30 or m.z > .62 or m.z < -.55: continue
                k = (int(p.x / ARA + 500), int(p.y / ARA + 500), int(p.z / ARA + 500))
                if k in dolu: continue
                dolu.add(k); P.append(p[:]); N.append(m[:])
        s.P, N = np.array(P), np.array(N); t = np.ones(len(N), bool) if alan is None else np.asarray(alan(s.P, N), bool); s.P, N = s.P[t], N[t]; P = s.P.tolist(); n = len(P); kd = KDTree(n); [kd.insert(p, i) for i, p in enumerate(P)]; kd.balance(); s.kd = kd; I, J, L = [], [], []
        for i in range(n):
            for _, j, d in kd.find_range(P[i], ARA * 2.1):
                if j != i: I.append(i); J.append(j); L.append(d)
        I, J, L = np.array(I), np.array(J), np.array(L)
        for _ in range(4):          # taş pürüzü değil duvarın yönü
            t = (N[I] * N[J]).sum(1) > -.1; q = N * 1.0; np.add.at(q, I[t], N[J[t]]); N = _birim(q)
        t = (N[I] * N[J]).sum(1) > .25; s.N, s.I, s.J, s.L, s.n = N, I[t], J[t], L[t], n; s.kapali = s._engel(Y, kacin, malzeme)

    def _engel(s, Y, kacin, malzeme):
        """Pencere, bayrak, çatı, demir, ateş ve verilen kutulara yakın noktalar"""
        k = np.zeros(s.n, bool); P, N = s.P, s.N
        for ad, b in Y.B.items():
            if ad in YOKSAY or ad in malzeme or ad in ('kursun',): continue
            v = np.unique(np.round(np.concatenate(b['V']) / .02).astype(int), axis=0) * .02; cam = ad == 'cam'; yan, on = (.105, .22) if cam else (.100, .13) if ad == 'bez' else (.045, .07)
            q = _Izgara(v, .25)
            for i in range(s.n):          # uzaklık duvar düzleminde ölçülür: cam çerçevenin gerisinde, bayrak önündedir
                w = q.yakin(P[i])
                if len(w): d = w - P[i]; h = d @ N[i]; k[i] |= bool(((np.abs(h) < on) & ((d * d).sum(1) - h * h < yan * yan)).any())
        for a in getattr(Y, 'ates', []): d = P - np.array(a[:3], float); k |= (np.hypot(d[:, 0], d[:, 1]) < .15) & (d[:, 2] > -.13) & (d[:, 2] < .34)
        for x0, x1, y0, y1, z0, z1 in kacin: k |= (P[:, 0] > x0) & (P[:, 0] < x1) & (P[:, 1] > y0) & (P[:, 1] < y1) & (P[:, 2] > z0) & (P[:, 2] < z1)
        return k

    def oturt(s, P, N, pay):
        """Noktaları duvarın gerçek yüzüne indirir, pay kadar dışarı alır"""
        O = []
        for p, n, h in zip(P, N, np.broadcast_to(pay, (len(P),))): q = s.agac.ray_cast(s.V(p + n * .11), s.V(-n), .24)[0]; O.append((np.array(q) if q is not None else p) + n * h)
        return np.array(O)


class _Izgara:
    """Nokta bulutunda yakın arama (hücreli)"""
    def __init__(s, V, h):
        s.h, s.d = h, {}; k = np.floor(V / h).astype(int); o = np.lexsort(k.T); k, V = k[o], V[o]; b = np.r_[0, np.flatnonzero(np.any(np.diff(k, axis=0), 1)) + 1, len(V)]
        for i, j in zip(b[:-1], b[1:]): s.d[tuple(k[i])] = V[i:j]
        s.bos = np.zeros((0, 3)); s.m = {}

    def yakin(s, p):
        c = tuple(np.floor(p / s.h).astype(int)); r = s.m.get(c)
        if r is None: q = [s.d[t] for x in (-1, 0, 1) for y in (-1, 0, 1) for z in (-1, 0, 1) for t in [(c[0] + x, c[1] + y, c[2] + z)] if t in s.d]; r = s.m[c] = np.concatenate(q) if q else s.bos
        return r


# ================================================================ büyüme
def _yay(Z, kok_, guc, mal):
    """Çok kaynaklı en kısa yol. → varış zamanı, geldiği nokta, tohumu"""
    n = Z.n; o = np.argsort(Z.I, kind='stable'); b = np.searchsorted(Z.I[o], np.arange(n + 1)).tolist(); J, W = Z.J[o].tolist(), mal[o].tolist(); T = [1e9] * n; G = [-1] * n; S = [-1] * n; H = []
    for t, L in enumerate(kok_):
        for i in L: T[i] = 0.0; S[i] = t; H.append((0.0, i))
    heapq.heapify(H)
    while H:
        d, i = heapq.heappop(H)
        if d > T[i]: continue
        k = 1.0 / guc[S[i]]
        for q in range(b[i], b[i + 1]):
            j, e = J[q], d + W[q] * k
            if e < T[j]: T[j] = e; G[j] = i; S[j] = S[i]; heapq.heappush(H, (e, j))
    return np.array(T), np.array(G), np.array(S)


def _akis(G, uc):
    """Uçlardan köke inen yollar → düğüm başına uç sayısı"""
    A = np.zeros(len(G), int)
    for i in uc:
        while i >= 0: A[i] += 1; i = G[i]
    return A


def _seyrelt(P, idx, d, g):
    """idx noktalarından birbirine d'den yakın olmayanlar"""
    sec, dolu = [], {}
    for i in g.permutation(idx):
        c = tuple(np.floor(P[i] / d).astype(int))
        if any(np.linalg.norm(P[j] - P[i]) < d for x in (-1, 0, 1) for y in (-1, 0, 1) for z in (-1, 0, 1) for j in dolu.get((c[0] + x, c[1] + y, c[2] + z), ())): continue
        dolu.setdefault(c, []).append(i); sec.append(int(i))
    return sec


def sarmasik(Y, tohumlar, kaplama, yas=1.0, izin=None, kacin=(), malzeme=TIRMANIR, cicek=0.0, ucgen=6000, tohum=7, kokler=True, alan=None):
    """Duvar dibinden tırmanan sarmaşık. Bina bittikten sonra bir kez çağrılır (bütün tohumlar birlikte).
    tohumlar: [(x, y[, z[, güç]])] duvar dibindeki başlangıçlar (en yakın duvar noktasına oturur; z > .3 ise gövdesi aşağıdan gelir). güç: o bitkinin hızı (1)
    kaplama: 0..1, dıştan görünen duvarın ne kadarı yeşerir · yas: 0..1, gövde kalınlığı, yaprak iriliği, kabarıklık
    izin(P, N) → bool dizisi: çıkabileceği yerler (P: n×3) · kacin: [(x0, x1, y0, y1, z0, z1)] kapı gibi açık kalacak kutular (pencere, bayrak, çatı, meşale kendiliğinden kaçınılır)
    alan(P, N) → bool dizisi: hangi yüzeyler bina cephesi sayılır (önündeki eşya ne tırmanılır ne paya girer)
    malzeme: tırmandığı yüzeyler (ahşap bina: S.TIRMANIR + ('ahsap0', 'ahsap1', 'ahsap2')) · cicek: 0..1 çiçekli uç · ucgen: sade gövdeye en çok üçgen
    → dict(cephe=m², oran=gerçek kaplama, yaprak=adet)"""
    g = np.random.default_rng(tohum); r0 = Y.r; Y.r = np.random.default_rng(tohum + 1)          # binanın rastgele dizisi bozulmaz
    try:
        Z = Yuzey(Y, malzeme, kacin, alan); P, N, n = Z.P, Z.N, Z.n; acik = ~Z.kapali & (np.ones(n, bool) if izin is None else np.asarray(izin(P, N), bool)); d0 = sum(len(q[2]) for q in Y.D) if Y.D is not None else 0
        olc_ = float(np.clip(np.ptp(P[:, 2]) / 3.6, .62, 1.0))          # küçük binada kök ve çiçek aralığı da küçük
        # --- yayılma hızı: düşey akan gürültü parmak parmak uzanan uçlar verir
        h1 = gurultu(P[:, 0], P[:, 1], P[:, 2] * .45, 2.3, tohum, 3); h2 = gurultu(P[:, 0], P[:, 1], P[:, 2] * .8, 4.6, tohum + 5, 3); I, J, L = Z.I, Z.J, Z.L; t = acik[I] & acik[J]; Z.I, Z.J, L = I[t], J[t], L[t]; uz = (P[Z.J, 2] - P[Z.I, 2]) / L
        mal = L * np.where(uz > 0, 1.62 - .86 * uz, 1.62 - .60 * uz) * np.exp(-2.1 * h1[Z.J]); K_, guc = [], []
        for q in tohumlar:
            c = np.array([q[0], q[1], q[2] if len(q) > 2 else .03], float); d = np.linalg.norm((P - c) * [1, 1, .6], axis=1) + 9 * ~acik; i = int(d.argmin()); Lk = [i]
            for j in np.argsort(np.linalg.norm(P - P[i], axis=1) + 9 * ~acik)[:60]:
                if len(Lk) < (3 if yas > .6 else 2 if yas > .3 else 1) and P[j, 2] < P[i, 2] + .05 and np.linalg.norm(P[Lk] - P[j], axis=1).min() > .06: Lk.append(int(j))
            K_.append(Lk); guc.append(q[3] if len(q) > 3 else 1.0)
        T, G, S = _yay(Z, K_, guc, mal)
        # --- kaplanan yer: zamanı gelen noktalar, uca doğru seyrelen boşluklarla
        hedef = int(kaplama * n * 1.06); sira = np.argsort(np.where(T < 1e8, T, 1e9)); erisen = int((T < 1e8).sum()); r_ = np.arange(n) / max(1.0, hedef * 1.32); bosluk = np.empty(n, bool); bosluk[sira] = h2[sira] < -.27 + .38 * np.clip(r_, 0, 1) ** 2.2; uygun = ~bosluk[sira] & (np.arange(n) < erisen); say = np.cumsum(uygun); son = int(np.searchsorted(say, hedef)) if say[-1] > hedef else erisen - 1; Ts = float(T[sira[son]]); dolu = (T <= Ts) & ~bosluk; yk = np.empty(n); yk[sira] = np.arange(n) / max(son, 1); yk = np.clip(.72 * yk + .28 * np.clip(T / Ts, 0, 1.3), 0, 1.3)          # yk: 0 kökte, 1 uçta
        # --- dallar: ikinci tur, işlek yolu ucuzlatır (dallar birleşip kalın gövde olur)
        uc = _seyrelt(P, np.flatnonzero(dolu & (yk > .06)), .15, g); filiz = _seyrelt(P, np.flatnonzero((T > Ts) & (T < Ts * 1.10) & acik), .20, g)[:int(26 + 70 * yas)]; A = _akis(G, uc)
        for _ in range(2): T2, G, _S = _yay(Z, K_, guc, mal * np.where(A[Z.J] > 2, .42, 1.0) * np.where(dolu[Z.J] | (A[Z.J] > 0), 1, 1.8)); A = _akis(G, uc + filiz)
        rk = lambda a: np.minimum((.0024 + .0010 * yas) * np.maximum(a, 1) ** (.40 + .09 * yas), .016 + .030 * yas); gor = np.zeros(n, bool); kokler_ = {i for q in K_ for i in q}; YP = []
        for i in sorted(uc + filiz, key=lambda i: -T2[i]):
            y = []
            while i >= 0: y.append(i); dur = gor[i]; gor[i] = True; i = -1 if dur else G[i]
            y = y[::-1]
            if len(y) < 2: continue
            p, nn, a = P[y], N[y], A[y].astype(float); bas = y[0] in kokler_
            if not bas: a[0] = a[1]
            if len(y) > 2: a = np.convolve(np.r_[a[0], a, a[-1]], [.25, .5, .25], 'valid')
            r = rk(a); r[-1] *= .6; p = _yumusat(p, 12 if a.max() > 12 else 6); nn = _birim(_yumusat(nn, 4)); r = r * (1 + (.45 * np.exp(-p[:, 2] / .10) if bas and p[0, 2] < .3 else 0)); p = Z.oturt(p, nn, r * .72 + .003)
            if bas:          # toprağa ya da görünmeyen dibe iner
                q0, n0 = p[0], nn[0] * [1, 1, 0]; ek = [q0 + n0 * .05 - [0, 0, q0[2] + .07], q0 + n0 * .018 - [0, 0, q0[2] * .5]] if q0[2] < .3 else [q0 - [0, 0, .55], q0 - [0, 0, .25]]; p = np.vstack([ek, p]); r = np.r_[r[0] * 1.5, r[0] * 1.15, r] if q0[2] < .3 else np.r_[r[0], r[0], r]
            _dal(Y, p, r, 9 if r.max() > .02 else 6 if r.max() > .006 else 4, .0095 + .0070 * olc_)
            if len(YP) < 40 and bas and p[2, 2] < .3: YP.append((p[1], nn[0], float(r[1])))
        # --- kökler: her bitkinin dibinde taşı kavrayıp toprağa giren kollar
        if kokler and yas > .3:
            for t, Lk in enumerate(K_):
                i = Lk[0]
                if P[i, 2] < .3: kok(Y, P[i, 0], P[i, 1], math.degrees(math.atan2(N[i, 1], N[i, 0])), boy=(.30 * yas + .06) * olc_, r=(.014 + .016 * yas) * olc_, n=5)
        # --- kabarıklık: yaprak kümeleri duvardan yastık yastık çıkar; yönleri bu tümseğe uyar
        kb = np.where(dolu, (.010 + .052 * yas * np.clip(.52 + 1.15 * gurultu(P[:, 0], P[:, 1], P[:, 2], 6.2, tohum + 9, 2), .05, 1.15)) * np.clip(1.12 - yk, .12, 1) ** .6, 0.0); d = P[Z.J] - P[Z.I]; gr = np.zeros((n, 3)); np.add.at(gr, Z.I, d * ((kb[Z.J] - kb[Z.I]) / (L * L))[:, None]); gr = gr / np.maximum(np.bincount(Z.I, minlength=n), 1)[:, None] * 2.2
        kalin = rk(A) * np.where(A > 0, 1, 0); ince = 1 - .90 * np.clip((_komsu_en(Z, kalin) - .0135) / .008, 0, 1) * np.clip(1.35 - P[:, 2] / .9, .12, 1)          # kalın gövdenin üstü seyrek: odunu görünür
        dip = np.min([np.linalg.norm((P - P[q[0]]) * [1, 1, .55], axis=1) for q in K_ if P[q[0], 2] < .3] or [np.full(n, 9.0)], 0); yog = np.where(dolu, (2.75 - 1.05 * np.clip(yk, 0, 1) ** 2) * (1 - .86 * yas * np.clip(1 - dip / (.30 * yas + .02), 0, 1) ** .7) * ince, 0); f_ = np.zeros(n); fy = [j for i in filiz for j in _yolda(G, i, dolu)]; f_[fy] = .75; yog = np.maximum(yog, f_)
        ad = np.floor(yog + g.random(n)).astype(int); q = np.repeat(np.arange(n), ad); m = len(q); genc = np.clip(yk[q] + .16 * g.normal(size=m), 0, 1); Nq = N[q]; yu = _birim(np.array([0, 0, 1.0]) - Nq * Nq[:, 2:]); yn = np.cross(yu, Nq); der = g.random(m) ** .55
        C = P[q] + yn * (g.random(m) - .5)[:, None] * ARA * 1.25 + yu * (g.random(m) - .5)[:, None] * ARA * 1.25; C = Z.oturt(C, Nq, .008 + kb[q] * der); boy = (.030 + .024 * yas) * (1.10 - .52 * genc ** 1.4) * (.78 + .44 * g.random(m))
        Nl = Nq * .80 - gr[q] * .9 + yu * (.50 + .25 * g.normal(size=m))[:, None] + yn * (.34 * g.normal(size=m))[:, None]; Tl = -yu * (.80 + .3 * g.random(m))[:, None] + yn * (.85 * g.normal(size=m))[:, None] + Nq * .42
        on = np.clip(.06 + .86 * genc ** 1.15 + .30 * (der - .55) + .13 * g.normal(size=m), 0, 1); iki = g.random(m); isik = np.clip(.18 + .86 * der * (.45 + .55 * np.clip(kb[q] / .05, 0, 1)) + .25 * genc, 0, 1); _yaprak(Y, C, Nl, Tl, boy, on, iki, isik, .92 + .26 * g.random(m))
        # --- çiçek: birkaç uçta öbek öbek
        cc = np.zeros((0, 3))
        if cicek > 0:
            ob = _seyrelt(P, np.flatnonzero(dolu & (yk > .42) & (kb > .012)), .46 * olc_, g); ob = ob[:int(round(cicek * len(ob)))]; sec = np.array([j for i in ob for _, j, _d in Z.kd.find_n(P[i].tolist(), 16) if dolu[j]], int)
            if len(sec): sec = np.unique(sec); sec = sec[g.random(len(sec)) < .46]; nn = N[sec]; cc = Z.oturt(P[sec], nn, kb[sec] + .020); _cicek(Y, cc, _birim(nn + [0, 0, .55] + .22 * g.normal(size=(len(sec), 3))), .0185 + .007 * g.random(len(sec)), 'krem')
        # --- komutan gözü: üstteki yapraklardan bütçe kadar kart
        if Y.D is not None:
            kal = max(0, ucgen - (sum(len(q_[2]) for q_ in Y.D) - d0)) // 6; w = (.35 + der) * (.7 + .3 * (boy / boy.max())) * np.where(C[:, 2] < 1.5, 1.0, .66); onde = Nq[:, 0] * .5 - Nq[:, 1] > -.12; sr = np.argsort(-(w * (.5 + g.random(m)))); dn = N[dolu][:, 0] * .5 - N[dolu][:, 1] > -.12; a1, a2 = float(dn.sum()), float((~dn).sum()); p1 = round(kal * a1 / max(a1 + ARKA * a2, 1)); k = np.r_[_esit(C, sr[onde[sr]], p1, a1 * ARA * ARA * .62), _esit(C, sr[~onde[sr]], kal - p1, a2 * ARA * ARA * .62)]; b_ = (.068 + .036 * yas) * (1.08 - .30 * genc[k]) * (.86 + .28 * g.random(len(k)))
            Nk = Nq[k] * .86 - gr[q[k]] * .6 + yu[k] * (.30 + .16 * g.normal(size=len(k)))[:, None] + yn[k] * (.20 * g.normal(size=len(k)))[:, None]; Tk = -yu[k] + yn[k] * (.42 * g.normal(size=len(k)))[:, None] + Nq[k] * .12; _kart(Y, C[k] + Nq[k] * .010 - _birim(Tk) * b_[:, None] * .30, Nk, Tk, b_, np.clip((on[k] * .58 + isik[k] * .34 + .15 * g.normal(size=len(k))) * 3, 0, 2.99).astype(int))
        o = olc(Y, Z); bilgi = dict(cephe=round(n * ARA * ARA * 1.0, 1), oran=round(o, 3), yaprak=m, cicek=len(cc), dal=len(uc) + len(filiz), nokta=n); Y.yesil = bilgi; print(f'[sarmaşık] {Y.ad}: ' + ' '.join(f'{k} {v}' for k, v in bilgi.items()), flush=True); return bilgi
    finally: Y.r = r0


def _esit(C, sira, adet, alan):
    """Sıradaki yapraklardan örtülü alana eşit dağılan adet kadarı"""
    if adet <= 0: return np.zeros(0, int)
    r = 1.05 * math.sqrt(alan / adet); L = C.tolist(); sec, kalan = [], sira.tolist()
    while len(sec) < adet and kalan and r > .004:
        dolu, sonra = {}, []; [dolu.setdefault((int(L[i][0] // r), int(L[i][1] // r), int(L[i][2] // r)), []).append(L[i]) for i in sec]
        for i in kalan:
            p = L[i]; c = (int(p[0] // r), int(p[1] // r), int(p[2] // r))
            if len(sec) >= adet or any((q[0] - p[0]) ** 2 + (q[1] - p[1]) ** 2 + (q[2] - p[2]) ** 2 < r * r for x in (-1, 0, 1) for y in (-1, 0, 1) for z in (-1, 0, 1) for q in dolu.get((c[0] + x, c[1] + y, c[2] + z), ())): sonra.append(i); continue
            dolu.setdefault(c, []).append(p); sec.append(i)
        kalan, r = sonra, r * .72
    return np.array(sec, int)


def _komsu_en(Z, a):
    """Noktanın ve komşularının en büyüğü"""
    e = a.copy(); np.maximum.at(e, Z.I, a[Z.J]); return e


def _yolda(G, i, dolu):
    """Filizin kaplanan bölgeye kadar olan yolu"""
    y = []
    while i >= 0 and not dolu[i]: y.append(i); i = G[i]
    return y


def olc(Y, Z, ornek=6000):
    """Duvarın yaprakla örtülü payı: noktadan dışarı bakınca yaprak var mı"""
    from mathutils.bvhtree import BVHTree
    b = Y.B.get(YAPRAK)
    if not b: return 0.0
    a = BVHTree.FromPolygons(np.concatenate(b['V']).tolist(), [tuple(dict.fromkeys(f)) for f in np.concatenate(b['F']).tolist()]); i = np.random.default_rng(3).permutation(Z.n)[:ornek]; O = (Z.P[i] + Z.N[i] * .14).tolist(); D = (-Z.N[i]).tolist(); return sum(a.ray_cast(o, d, .15)[0] is not None for o, d in zip(O, D)) / len(i)


# ================================================================ kök
def kok(Y, x, y, yon, boy=.34, r=.026, n=5, z=.0):
    """Temel taşını kavrayıp toprağa giren kökler. (x, y): gövdenin duvara değdiği yer, yon: duvarın baktığı yön (derece), boy: en uzun kökün boyu, r: dipteki kalınlık"""
    g = Y.r; a0 = math.radians(yon); D = np.array([math.cos(a0), math.sin(a0), 0]); S = np.array([-D[1], D[0], 0]); o = np.array([x, y, z])
    for i in range(n):
        q = (-1 + 2 * i / max(1, n - 1)); q = math.copysign(abs(q) ** .55, q) * 1.36 + g.normal() * .13; d = D * math.cos(q) + S * math.sin(q); L = boy * (.62 + .45 * g.random()) * (.62 + .38 * abs(math.sin(q))); m = 11; t = np.linspace(0, 1, m); yan = np.cross(d, [0, 0, 1]); w = np.sin(t * (4.2 + 2.5 * g.random()) + g.random() * 6) * L * .085 * t
        yuk = np.where(t < .32, .115 * np.clip(1 - t / .32, 0, 1) ** 1.6 * (.75 + .5 * abs(math.cos(q))) + r * .35, r * .35 - .05 * np.clip((t - .32) / .68, 0, 1) ** 2.2); P = o + D * r * .5 + d * (t * L)[:, None] + yan * w[:, None] + np.array([0, 0, 1.0]) * yuk[:, None]
        _dal(Y, _yumusat(P, 2), r * (.78 + .3 * g.random()) * (1 - .80 * t) + .0025, 8)
        if g.random() < .7: k = int(m * .45); u = d * .7 + yan * g.choice([-1, 1]) * .8; e = np.linspace(0, 1, 6)[:, None]; _dal(Y, P[k] + u * e * L * .34 - np.array([0, 0, 1.0]) * e ** 2 * .035, r * .42 * (1 - .75 * e[:, 0]) + .002, 5)


# ================================================================ asma: çardak, kapı üstü, ip boyunca
def asma(Y, yol, salkim=6, sarkma=.10, yaprak=84, boy=.058, kalin=.012, cicek=0.0, uzum=True):
    """Verilen yol boyunca sarılan asma. yol: [(x, y, z), …] (kiriş, çardak ya da kapı kemeri; ilk nokta kökse z=0). salkim: üzüm sayısı, sarkma: aşağı inen sürgün boyu, yaprak: metre başına adet"""
    g = Y.r; P = np.array(yol, float); L = np.r_[0, np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))]; m = max(4, int(L[-1] / .035)); t = np.linspace(0, L[-1], m); A = np.stack([np.interp(t, L, P[:, i]) for i in range(3)], 1); A = _yumusat(A, 3); d = _birim(np.gradient(A, axis=0)); u = _birim(np.cross(d, np.where(np.abs(d[:, 2:]) < .85, [[0, 0, 1.0]], [[1.0, 0, 0]]))); v = np.cross(u, d); f = t / .17 * 2 * math.pi * .32; s = kalin * 1.5
    B = A + (u * np.cos(f)[:, None] + v * np.sin(f)[:, None]) * s; _dal(Y, B, kalin * (1 - .72 * t / L[-1]) + .002, 7); C_, N_, T_, b_, o_ = [], [], [], [], []
    def yap(C, n, k=1.0): C_.append(C); N_.append(n); T_.append(np.array([0, 0, -1.0]) + .7 * g.normal(size=3)); b_.append(boy * k * (.72 + .5 * g.random())); o_.append(np.clip(1.15 - k + .35 * g.random(), 0, 1))
    for i in g.integers(0, m, int(L[-1] * yaprak)):
        n = _birim(g.normal(size=3) * .6 + [0, 0, .85] + v[i] * .2); yap(B[i] + n * (.012 + .03 * g.random()), n)
    for i in np.linspace(m * .22, m - 2, max(1, int(L[-1] / .16))).astype(int):          # aşağı sarkan sürgünler
        h = sarkma * (.45 + .75 * g.random()); e = np.linspace(0, 1, 6); q = B[i] + np.stack([.03 * g.normal() * e, .03 * g.normal() * e, -h * e], 1); _dal(Y, q, .0028 * (1 - .6 * e), 4); [yap(p + g.normal(size=3) * .008, _birim(np.array([*g.normal(size=2), .5])), 1 - .5 * x) for p, x in zip(q[1:], e[1:]) for _ in range(2)]
    C, N, T, b, o = (np.array(q) for q in (C_, N_, T_, b_, o_)); k = len(C); w = .45 + .5 * g.random(k); _yaprak(Y, C, N, T, b, o, g.random(k), w, 1.12); q = np.arange(k)[::3]; _kart(Y, C[q], N[q], T[q], b[q] * 1.45, np.clip(o[q] * 3, 0, 2.99).astype(int))
    if uzum:
        for i in g.choice(np.arange(int(m * .25), m - 1), min(salkim, m // 2), replace=False): _salkim(Y, B[i] - [0, 0, .015], .075 + .035 * g.random())
    if cicek: i = g.integers(int(m * .2), m, int(cicek * L[-1] * 26)); n = _birim(g.normal(size=(len(i), 3)) + [0, 0, .5]); _cicek(Y, B[i] + n * .035, n, .017, 'krem')


def _salkim(Y, c, h):
    """Üzüm salkımı: aşağı doğru daralan taneler"""
    g = Y.r; n = 22; t = np.sort(g.random(n)); a = g.random(n) * 6.283; R = .021 * np.sin(np.clip(t * 1.25 + .28, 0, math.pi)) ** .8 * (1.15 - .7 * t); C = c + np.stack([np.cos(a) * R, np.sin(a) * R, -t * h], 1); k = np.linspace(.05, math.pi - .05, 5); V0, F = Q._donel(np.sin(k) * .0085, -np.cos(k) * .0085, 7, (0, 0)); V = (C[:, None] + V0).reshape(-1, 3); m = len(V0); Y.ekle(CICEK, V, (F[None] + (np.arange(n) * m)[:, None, None]).reshape(-1, 4), V, .85, .97, np.repeat(g.random(n), m), dus=False)
    Y.dus(GOVDE, *_koni(c, .022, h), 'kutu')


def _koni(c, r, h):
    a = np.arange(5) / 5 * 6.283; V = np.vstack([c + np.stack([np.cos(a) * r, np.sin(a) * r, 0 * a - h * .22], 1), [c, c - [0, 0, h]]]); i = np.arange(5); j = (i + 1) % 5; return V, np.concatenate([np.stack([i, j, 0 * i + 5], 1), np.stack([j, i, 0 * i + 6], 1)])


# ================================================================ duvar dibi gülü
def gul(Y, x, y, r=.17, h=.34, n=9, renk='pembe', yon=None, yaprak=360):
    """Gül çalısı: topraktan yay çizerek açılan dallar, yaprak ve katlı çiçek. n: çiçek sayısı, renk: 'krem' | 'pembe' | 'kirmizi', yon: duvarın baktığı yön (derece; verilirse duvara yaslanır)"""
    g = Y.r; o = np.array([x, y, 0.0]); U = []; D = np.array([math.cos(math.radians(yon)), math.sin(math.radians(yon)), 0]) if yon is not None else np.zeros(3)
    for i in range(9):          # ilk beşi dıştaki yaylar, ötekiler ortadaki dik dallar
        ic = i >= 5; a = i / 5 * 6.283 + g.random() * .6; d = np.array([math.cos(a), math.sin(a), 0]); d = d - D * min(0, float(d @ D)) * .8; t = np.linspace(0, 1, 9)[:, None]; H = h * (.78 + .34 * g.random()) * (1.08 if ic else .92); P = o + d * r * (.10 + (.42 if ic else .85) * t ** 1.3) + np.array([0, 0, 1.0]) * (H * np.sin(t * (1.5 if ic else 1.95)) - .03 * (1 - t)); _dal(Y, P, .0066 * (1 - .6 * t[:, 0]), 5, 0); U.append(P)
    U = np.array(U); i, j = g.integers(0, 9, yaprak), np.clip(1 + (8 * g.random(yaprak) ** .8).astype(int), 1, 8); e = g.random(yaprak)[:, None]; C = U[i, j] * e + U[i, j - 1] * (1 - e); m = o + [0, 0, h * .42]; yn = _birim(_birim(C - m) * .7 + .8 * g.normal(size=(yaprak, 3))); C = C + yn * .012; C[:, 2] = np.maximum(C[:, 2], .015)
    N = _birim(_birim(C - m) * .8 + [0, 0, .70] + .30 * g.normal(size=(yaprak, 3))); T = yn + _birim(C - m) * .5 - [0, 0, .25]; s = .027 + .017 * g.random(yaprak); on = np.clip(.12 + .55 * C[:, 2] / h + .2 * g.normal(size=yaprak), 0, 1); _yaprak(Y, C, N, T, s, on, g.random(yaprak), np.clip(C[:, 2] / h + .1, .15, 1), .95); k = np.arange(yaprak)[::7]; _kart(Y, C[k], N[k], T[k], s[k] * 1.9, np.clip(on[k] * 3, 0, 2.99).astype(int))
    q = U[g.integers(0, 9, n), g.integers(6, 9, n)]; q[:min(n, 9)] = U[:min(n, 9), 8]; N = _birim(_birim(q - m) + [0, 0, .8] + .2 * g.normal(size=(n, 3))); _cicek(Y, q + N * .006, N, .023 + .008 * g.random(n), renk, kat=3)


# ================================================================ komutan gözünün ortak yaprak resimleri (fp_yapi.py çağırır)
AZ, EG = 8, (.12, .52)          # yön dilimi sayısı, yukarı bakış basamakları


def kart_yon(V, tur):
    """Kartların baktığı yön (n×3)"""
    F = SEKIL(tur)[1]; return _birim(np.cross(V[:, F[:, 1]] - V[:, F[:, 0]], V[:, F[:, 2]] - V[:, F[:, 0]]).sum(1))


def kart_dilimi(N):
    """Yön → (azimut dilimi, eğim basamağı)"""
    return np.round(np.arctan2(N[:, 1], N[:, 0]) / (2 * math.pi / AZ)).astype(int) % AZ, (N[:, 2] > (EG[0] + EG[1]) / 2).astype(int)


# öbeğin yaprakları: sapın yeri (x, y), ucun açısı (derece, 0 aşağı), boy, öne çıkma
_OB = [(.02, .42, 0, .60, .02), (.22, .30, 58, .50, .03), (-.20, .26, -60, .50, .03), (.02, .06, 172, .46, .02), (.12, .16, 18, .46, .11), (-.13, .30, -24, .44, .12), (.03, .02, -150, .30, .10)]


def ornek(Y, tur, az, eg, c):
    """Kartın dokusunun pişeceği ayrıntılı örnek: yaprak öbeği ya da çiçek. → kartın köşeleri"""
    a = az * 2 * math.pi / AZ; k = EG[eg]; N = np.array([[math.cos(a) * math.sqrt(1 - k * k), math.sin(a) * math.sqrt(1 - k * k), k]]); X, T, N = _cerceve(N, np.array([[0, 0, -1.0]])); C = np.array([c], float); s = .080; L, F = SEKIL(tur); V = C + s * (X * L[:, :1] + T * L[:, 1:2] + N * L[:, 2:]); g = np.random.default_rng(int(tur * 100 + az * 2 + eg))
    if tur < 3:
        q = V - N * .010; Y.ekle(YAPRAK, q, np.c_[F, F[:, 2]], q, .0, .2, .0, uv=np.full((len(q), 2), .33), dus=False)          # aradaki derin gölge
        o = np.array(_OB); r = np.radians(o[:, 2] + 9 * g.normal(size=len(o))); t = X * np.sin(r)[:, None] + T * np.cos(r)[:, None]; n = N + t * .16 + .16 * g.normal(size=(len(o), 3)); on = np.clip([.02, .32, .68][tur] + .14 * g.normal(size=len(o)) + o[:, 4] * 1.4, 0, 1); _yaprak(Y, C + s * (X * o[:, :1] + T * o[:, 1:2] + N * o[:, 4:]), n, t, s * o[:, 3], on, .15 + .7 * g.random(len(o)), np.clip([.02, .22, .48][tur] + o[:, 4] * 3.2, 0, 1), 1.05)
    else: _cicek(Y, C + T * s * .46 + N * .004, N, s * .50, [.12, .50, .88][tur - 3], kat=2)
    return V
