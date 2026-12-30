"""Birliklerin orta (lo), uzak (far) ve gölge (shade) ağları: yakın ağdan (hi) kenar çökertmeyle türetilir. Blender gerekmez.
  python art/fp/birlik_uzak.py knight [soldier …] [kaynak=client/assets/fp] [cikti=klasör] [lo=3000 shade=1100 far=900]
export_infantry.py paketi yazınca bunu kendisi çağırır. Pakette yalnız <tür>.lo.*, .far.*, .shade.* yazılır; öteki dizilere dokunulmaz.

Eski yol (Blender WELD + DECIMATE, üçgen bütçesi bütün ağa ortak) yüzlerce küçük kapalı parçayı (yele telleri, tuğ) koruyup bütçeyi tek parça
büyük yüzeylerden alıyordu: atın bacakları ve örtüsü, piyadenin dizleri yok oluyordu. Burada ölçü sayı değil sapmadır (cm):
  * Çökme yarım kenardır (köşe, var olan komşusuna gider): konum, doku yeri, normal ve kemik hep yakın ağın kendi değeridir.
  * Aynı yerdeki köşeler tektir ve kemik ağırlıklarını taşır (orta ağ en çok 3, uzak ağ 2 kemik): eklemde yarık açılmaz, üst üste giysiler birlikte bükülür.
  * Hiç görünmeyen yüz (kabuğun iç yüzü, örtünün altındaki gövde) baştan atılır: hem bütçe görünene kalır hem sadeleşen dış yüzü delmez.
  * Kemik ağırlığı farklı köşeler geç birleşir (diz, dirsek, toynak bileği yerinde kalır); ayak ve baş daha sıkı tutulur.
Renk: doku yeri (uv) aynen taşınır, üç ağ da yakın ağın dokusunu giyer. Orta ağa ayrıca dokunun yerel ortalaması ve baskın kemik yazılır
(col, ext: dive.js ile viewmodel.js okur). Kurdun orta ağı sağlamdır: değişmez, uzak ve gölge ağları ondan türer."""
import heapq, json, os, struct, sys, time
import numpy as np
from PIL import Image
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components
from scipy.spatial import cKDTree

KOK = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
NP = {'f4': np.float32, 'u4': np.uint32, 'u2': np.uint16, 'i2': np.int16, 'u1': np.uint8, 'i1': np.int8}
TIP = {np.dtype(v).name: k for k, v in NP.items()}
HEDEF = {'lo': 2600, 'shade': 1200, 'far': 1000}                      # üçgen; at ve komutan aşağıda
OZEL = {'knight': {'lo': 3000, 'shade': 1400, 'far': 1200}, 'commander': {'lo': 4400, 'shade': 1800, 'far': 1500}, 'wolf': {'shade': 520, 'far': 400}, 'wolf_alpha': {'shade': 520, 'far': 400}}
KIRINTI = {'lo': .025, 'shade': .055, 'far': .050}                     # bundan küçük bağımsız parça çizilmez (m; birim boyu ~1 m)
SIKI = {k: 6.0 for k in ('knR', 'knL', 'anR', 'anL', 'toeR', 'toeL')}; SIKI.update({k: 3.0 for k in ('head', 'migfer', 'kafa', 'bas', 'cene')})
SIKI.update({k: 40.0 for k in ('esyaR', 'esyaL', 'kiris', 'ok')}); SIKI.update({b + y: 1.6 for b in ('sh', 'el', 'tw', 'wr') for y in ('R', 'L')}); SIKI.update({b + y: 3.0 for b in ('fe', 'fk', 'ff', 'hh', 'hs', 'hk', 'hf', 'ht') for y in ('R', 'L')})      # at ve kurt bacağı; yay, mızrak ve kılıç incedir
KEMIK_SAY = {'lo': 3, 'shade': 2, 'far': 2}
K_EN, K_KEMIK, K_BOY = .4, .16, .0015                                 # en çok oynayan yüzeyin payı, kemik farkı ve kenar boyunun bedeli (kenar boyunun karesiyle)
PAY = 1.1                                                              # örtü altındaki köşenin içeri çekilme payı (sapmanın katı)


def oku(yol):
    b = open(yol, 'rb').read(); n = struct.unpack('<I', b[4:8])[0]; m = json.loads(b[8:8 + n])
    if b[:4] != b'KFP1': raise ValueError(f'{yol}: KFP1 değil')
    return m, {k: np.frombuffer(b, NP[t], s, 8 + n + o) for k, (t, o, s) in m.pop('arrays').items()}


def yaz(yol, meta, diz):
    arr, blob = {}, bytearray()
    for k, a in diz.items(): blob += b'\0' * (-len(blob) % 4); arr[k] = [TIP[a.dtype.name], len(blob), int(a.size)]; blob += np.ascontiguousarray(a).tobytes()
    j = json.dumps({**meta, 'arrays': arr}, separators=(',', ':')).encode(); j += b' ' * (-(8 + len(j)) % 4); g = f'{yol}.{os.getpid()}.tmp'
    with open(g, 'wb') as f: f.write(b'KFP1' + struct.pack('<I', len(j)) + j + bytes(blob))
    os.replace(g, yol)                                                 # tek adımda: canlı sunucu yarım dosya görmez


def parcalar(n, F):
    return connected_components(coo_matrix((np.ones(len(F) * 2), (np.r_[F[:, 0], F[:, 1]], np.r_[F[:, 1], F[:, 2]])), (n, n)), False)[1]


class Sade:
    """Yarım kenar çökertme. K: üçgenin köşeleri (kaynaşık), S: aynı köşelerin yakın ağdaki asıl köşeleri (doku yeri, normal)."""
    def __init__(s, P, F, asil, ada, agir, onem):
        s.P = P.tolist(); s.K = F.tolist(); s.S = asil.tolist(); s.ada = ada.tolist(); s.W = agir; s.on = onem.tolist(); n = len(P)
        s.canli = [True] * len(F); s.say = len(F); s.par = parcalar(n, F).tolist(); s.pt = np.bincount(np.array(s.par)[F[:, 0]], minlength=n).tolist(); s.vt = [set() for _ in range(n)]
        a, b, c = P[F[:, 0]], P[F[:, 1]], P[F[:, 2]]; N = np.cross(b - a, c - a); A = np.linalg.norm(N, axis=1); N /= np.maximum(A, 1e-20)[:, None]; A *= .5
        r = np.array(s.par); s.alan = np.bincount(r[F[:, 0]], A, n).tolist(); alt, ust = np.full((n, 3), 9.0), np.full((n, 3), -9.0); v = F.ravel(); np.minimum.at(alt, r[v], P[v]); np.maximum.at(ust, r[v], P[v]); s.boy = np.linalg.norm(ust - alt, axis=1).tolist()
        Q = np.zeros((n, 10)); w = np.zeros(n)
        def ekle(v, N, d, g): q = np.stack([N[:, 0] ** 2, N[:, 0] * N[:, 1], N[:, 0] * N[:, 2], N[:, 0] * d, N[:, 1] ** 2, N[:, 1] * N[:, 2], N[:, 1] * d, N[:, 2] ** 2, N[:, 2] * d, d * d], 1) * g[:, None]; np.add.at(Q, v, q)
        d = -(N * a).sum(1)
        for j in range(3): ekle(F[:, j], N, d, A); np.add.at(w, F[:, j], A)
        E = np.sort(np.concatenate([F[:, [0, 1]], F[:, [1, 2]], F[:, [2, 0]]]), 1); T = np.tile(np.arange(len(F)), 3); _, ilk, kac = np.unique(E, axis=0, return_index=True, return_counts=True); ku = ilk[kac == 1]      # açık kenar: kumaşın ucu
        e, t = E[ku], T[ku]; y = P[e[:, 1]] - P[e[:, 0]]; L = np.linalg.norm(y, axis=1); m = np.cross(y, N[t]); m /= np.maximum(np.linalg.norm(m, axis=1), 1e-20)[:, None]; d = -(m * P[e[:, 0]]).sum(1)
        for j in (0, 1): ekle(e[:, j], m, d, L * L * .5)
        s.Q, s.w, s.ver, s.hp = Q.tolist(), np.maximum(w, 1e-12).tolist(), [0] * n, []
        for t, k in enumerate(s.K):
            for v in k: s.vt[v].add(t)
        for v in range(n):
            if s.vt[v]: s.kenarlar(v, True)

    def komsu(s, v): return {x for t in s.vt[v] for x in s.K[t]} - {v}

    def bedel(s, a, b):
        x, y, z = s.P[b]; q = s.Q[a]; e = (q[0] * x + 2 * (q[1] * y + q[2] * z + q[3])) * x + (q[4] * y + 2 * (q[5] * z + q[6])) * y + (q[7] * z + 2 * q[8]) * z + q[9]
        p = s.P[a]; L = (p[0] - x) ** 2 + (p[1] - y) ** 2 + (p[2] - z) ** 2; A, B = s.W[a], s.W[b]; f = sum(abs(A.get(k, 0) - B.get(k, 0)) for k in A.keys() | B.keys()) * .5
        e = max(e, 0) / s.w[a]
        for t in s.vt[a]:                                               # en çok oynayan yüzey: ortalama tek başına ince sapı kalın başa yayar
            k = s.K[t]
            if b in k: continue
            i, j, l = s.P[k[0]], s.P[k[1]], s.P[k[2]]; ux, uy, uz, vx, vy, vz = j[0] - i[0], j[1] - i[1], j[2] - i[2], l[0] - i[0], l[1] - i[1], l[2] - i[2]; nx, ny, nz = uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx; g = nx * nx + ny * ny + nz * nz
            if g > 1e-20: h = nx * (x - i[0]) + ny * (y - i[1]) + nz * (z - i[2]); e = max(e, K_EN * h * h / g)
        return e * max(s.on[a], s.on[b]) + L * (K_KEMIK * f + K_BOY)

    def kenarlar(s, v, tek=False):
        for u in s.komsu(v):
            if tek and u < v: continue
            c, d = s.bedel(v, u), s.bedel(u, v); heapq.heappush(s.hp, (c, v, u, s.ver[v], s.ver[u]) if c <= d else (d, u, v, s.ver[u], s.ver[v]))

    def olur(s, a, b):
        """Hiçbir üçgen ters dönmesin, iğneye dönüşmesin; parça büsbütün yok olmasın"""
        P, ol = s.P, 0; bx, by, bz = P[b]
        for t in s.vt[a]:
            k = s.K[t]
            if b in k: ol += 1; continue
            i = k.index(a); c, d = P[k[i - 2]], P[k[i - 1]]; ax, ay, az = P[a]; ux, uy, uz = d[0] - c[0], d[1] - c[1], d[2] - c[2]
            vx, vy, vz = ax - c[0], ay - c[1], az - c[2]; nx, ny, nz = uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx; vx, vy, vz = bx - c[0], by - c[1], bz - c[2]; mx, my, mz = uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx
            m = mx * mx + my * my + mz * mz; n = nx * nx + ny * ny + nz * nz; u = max(ux * ux + uy * uy + uz * uz, vx * vx + vy * vy + vz * vz)
            if m < u * u * 4e-4 or nx * mx + ny * my + nz * mz < .35 * (m * n) ** .5: return False
        return s.pt[s.par[a]] > ol

    def cok(s, a, b):
        es = {}; ub = {}                                                # a'nın asıl köşesi → b'ninki (ortak üçgenden); adaya göre b'nin köşeleri
        for t in s.vt[b]: x = s.S[t][s.K[t].index(b)]; ub.setdefault(s.ada[x], x)
        ol = [t for t in s.vt[a] if b in s.K[t]]
        for t in ol: k = s.K[t]; es[s.S[t][k.index(a)]] = s.S[t][k.index(b)]
        for t in ol:
            for v in s.K[t]: s.vt[v].discard(t)
            s.canli[t] = False
        s.say -= len(ol); s.pt[s.par[a]] -= len(ol)
        for t in s.vt[a]:
            i = s.K[t].index(a); x = s.S[t][i]; s.K[t][i] = b; s.S[t][i] = es.get(x, ub.get(s.ada[x], x)); s.vt[b].add(t)      # adası b'de yoksa kendi doku yeri kalır: komşu desene taşmaz
        s.vt[a] = set(); s.Q[b] = [x + y for x, y in zip(s.Q[a], s.Q[b])]; s.w[b] += s.w[a]; s.ver[a] += 1; s.ver[b] += 1; s.kenarlar(b)

    def indir(s, hedef):
        bekle = []; son = 0
        while s.say > hedef and s.hp:
            c, a, b, va, vb = h = heapq.heappop(s.hp)
            if va != s.ver[a] or vb != s.ver[b]: continue
            if s.olur(a, b): s.cok(a, b)
            elif s.olur(b, a) and s.bedel(b, a) < c * 4 + 1e-6: s.cok(b, a)
            else: bekle.append(h); continue
            son = c
        for h in bekle: heapq.heappush(s.hp, h)
        return son ** .5

    def kirinti(s, en):
        """Küçük parça ve telden ince parça (yay kirişi) düşer; ölçü yakın ağdaki boydur"""
        for t, k in enumerate(s.K):
            r = s.par[k[0]]
            if s.canli[t] and (s.boy[r] < en or s.alan[r] < en * .25 * s.boy[r]):
                s.canli[t] = False; s.say -= 1
                for v in k: s.vt[v].discard(t)

    def sonuc(s): c = np.array(s.canli); return np.array(s.K)[c], np.array(s.S)[c], c


def lin(c): return np.where(c <= .04045, c / 12.92, ((c + .055) / 1.055) ** 2.4)
def srgb(b): return np.where(b <= .0031308, b * 12.92, 1.055 * np.maximum(b, 1e-6) ** (1 / 2.4) - .055)


class Boya:
    """Yakın ağın yüzeyinden örnekler: konum, normal, doğrusal renk, takım payı, malzeme sınıfı"""
    def __init__(s, klasor, tur, P, F, N, uv, don, par, kod, kemik, ad):
        im = lambda k: np.asarray(Image.open(os.path.join(klasor, f'unit_{tur}_{k}.webp')).convert('RGB'), np.float32) / 255
        def kucuk(a, n=512): g = a.shape[0] // n; return a[:n * g, :n * g].reshape(n, g, n, g, -1).mean((1, 3))
        base, team, orm = kucuk(lin(im('base'))), kucuk(im('team')[..., :1] ** 2 * 1.6), kucuk(im('orm')); rng = np.random.default_rng(1)
        A = np.linalg.norm(np.cross(P[F[:, 1]] - P[F[:, 0]], P[F[:, 2]] - P[F[:, 0]]), axis=1) * .5; n = np.maximum(2, (A / .007 ** 2).astype(int)); t = np.repeat(np.arange(len(F)), n); r = rng.random((len(t), 2)); r = np.where(r.sum(1, keepdims=True) > 1, 1 - r, r); b = np.c_[1 - r.sum(1), r][..., None]
        al = lambda x: (x[F[t]] * b).sum(1); u = al(uv); y, x = np.clip(((1 - u[:, 1]) * 512).astype(int), 0, 511), np.clip((u[:, 0] * 512).astype(int), 0, 511); s.P, s.N, s.par, s.kod = al(P), al(N), par[F[t, 0]], kod[F[t, 0]].astype(int); s.yz = t
        o = orm[y, x]; c = base[y, x]; s.T = team[y, x, 0]; s.C = c * (.55 + .45 * o[:, :1]); s.don = al(don[:, None])[:, 0]; K = kemik[F[t, 0]]; s.yan = np.array([(k[-1] == 'R') - (k[-1] == 'L') for k in ad])[K]; esya = np.isin(K, [i for i, k in enumerate(ad) if k.startswith(('esya', 'kalkan', 'kiris', 'ok'))]); bas = np.isin(K, [i for i, k in enumerate(ad) if k in ('head', 'neck')])
        g = srgb(c); sicak = g[:, 0] - g[:, 2]; met, puruz = o[:, 2], o[:, 1]; tk = s.T > .22
        # sınıf: [metal, pürüz kodu, takım kumaşı mı]; kodlar export_infantry.py HUCRE ile aynı
        kod = np.select([(met > .34) & (met < .74) & ~esya & (sicak < .06), (met >= .5) & (sicak > .10), met >= .5, s.don > .5, s.don > 0, esya & (puruz < .85), puruz > .80, sicak < .07, bas], [1, 2, 3, 4, 5, 6, 7, 8, 9], 10); s.sin = kod * 2 + (tk & (met < .5))
        s.tab = np.array([(0, 0), (.80, .50), (.95, .36), (.94, .30), (0, .55), (0, .58), (0, .74), (0, .86), (0, .70), (0, .52), (0, .62)]); s.agac = {}

    def ver(s, K, S, P, N, par, yon):
        """Her köşeye (konum, asıl köşe, sınıf) renk ve sınıf. Dönen: köşe başına (T·3) renk [0..255], ext üçlüsü"""
        T = len(K); q = P[K]; m = q.mean(1); g = np.cross(q[:, 1] - q[:, 0], q[:, 2] - q[:, 0]); L = np.linalg.norm(g, axis=1); g *= (yon / np.maximum(L, 1e-12))[:, None]; L = np.sqrt(L); C = np.zeros((T, 3, 3)); X = np.zeros((T, 3, 3), int)
        for r in np.unique(par[K[:, 0]]):
            if r not in s.agac: i = np.nonzero(s.par == r)[0]; s.agac[r] = (cKDTree(s.P[i]), i)
        for t in range(T):
            ag, i = s.agac[par[K[t, 0]]]; j = i[ag.query_ball_point(m[t], max(.012, .55 * L[t]))]; j = j[(s.N[j] @ g[t]) > .2] if len(j) else j
            if len(j) < 4: j = i[ag.query(m[t], min(12, len(i)))[1]].reshape(-1)
            kac = np.bincount(s.sin[j]); sn = int(kac.argmax()); jj = j[s.sin[j] == sn]; X[t, :, 0], X[t, :, 1], X[t, :, 2] = *np.round(s.tab[sn >> 1] * 255), 255 * (sn & 1)
            for k in range(3): w = np.exp(-((s.P[jj] - q[t, k]) ** 2).sum(1) / (.5 * L[t] + .008) ** 2) + 1e-9; w /= w.sum(); C[t, k] = w @ s.C[jj] if not sn & 1 else tas(w @ s.T[jj])
        return C, X


def gizli(P, F, kod, ad, boya, kemik):
    """Hiç görünmeyen üçgenler (doğru = atılır): kabuk kumaş ve zırhın iç yüzü, başka parçanın altında kalan gövde. İkisi de sadeleşince dış yüzü deler."""
    ag = cKDTree(boya.P); par = parcalar(len(P), F); c = P[F].mean(1); n = np.cross(P[F[:, 1]] - P[F[:, 0]], P[F[:, 2]] - P[F[:, 0]]); A = np.linalg.norm(n, axis=1); n /= np.maximum(A, 1e-20)[:, None]; ip = par[F[:, 0]]
    # Yakın ağda bazı yamaların yüzü ters yöndedir (çift yüzlü çizildiğinden görünmez). Yama: sarımı kenardan kenara tutarlı üçgenler; dışını kendi sarım sayısının işareti gösterir
    D = np.concatenate([F[:, [0, 1]], F[:, [1, 2]], F[:, [2, 0]]]); T = np.tile(np.arange(len(F)), 3); E = np.sort(D, 1); o = np.lexsort(E.T); D, E, T = D[o], E[o], T[o]; es = (E[1:] == E[:-1]).all(1)
    cift = es & ~np.r_[False, es[:-1]] & ~np.r_[es[1:], False] & (D[1:, 0] != D[:-1, 0]); ym = parcalar(len(F), np.c_[T[1:][cift], T[:-1][cift], T[:-1][cift]]); ps = ym.max() + 1; yon, vur = np.ones(len(F)), np.zeros(len(F)); rng = np.random.default_rng(2)
    for r in range(ps):
        i = np.nonzero(ym == r)[0]
        if len(i) < 4: continue
        j = rng.choice(i, min(200, len(i)), False); f = c[i][None] - c[j][:, None]; L = np.linalg.norm(f, axis=2); g = np.where(L > .004, (f * n[i][None]).sum(2) / np.maximum(L, .004) ** 3 * A[i], 0).sum(1)
        if g @ A[j] >= 0: continue
        dis = 0                                                         # hemen dışında aynı parçanın karşı yüzü varsa bu, kabuğun iç katıdır: yönü doğru
        for t, k in zip(j, ag.query_ball_point(c[j] - n[j] * .008, .012)): k = np.array(k, int); k = k[(boya.par[k] == ip[t]) & (boya.N[k] @ n[t] < -.5)] if len(k) else k; dis += A[t] * (len(k) > 0)
        if dis < .5 * A[j].sum(): yon[i] = -1.0
    n *= yon[:, None]; boya.N *= yon[boya.yz][:, None]; boya.yon = yon
    ince = np.zeros(len(F), bool); acik = np.isin(kemik[F[:, 0]], [i for i, k in enumerate(ad) if k.startswith(('esya', 'kalkan', 'kiris', 'ok', 'cape', 'pel2', 'dizgin', 'k1', 'k2', 'k3'))]); serbest = (np.bincount(ip, acik) / np.maximum(np.bincount(ip), 1) > .3)[ip]      # pelerin, silah, dizgin, kuyruk: iki yüzü de görünür
    for i, j in enumerate(ag.query_ball_point(c - n * .007, .012)):          # arkasında aynı parçanın ters bakan yüzü var mı (kabuk)
        if serbest[i]: continue
        j = np.array(j, int); j = j[(boya.par[j] == ip[i]) & (boya.N[j] @ n[i] < -.6)]
        if len(j): d = boya.P[j] - c[i]; h = d @ n[i]; ince[i] = ((h < .0005) & (h > -.018) & (np.linalg.norm(d - h[:, None] * n[i], axis=1) < .009)).any()
    yk = np.array([(k[-1] == 'R') - (k[-1] == 'L') for k in ad])[kemik]; yan = yk[F[:, 0]]; ark = np.zeros(len(F))                                              # vur: önünde (ark: arkasında) aynı parçanın karşı duvarı var mı
    for r in range(par.max() + 1):
        i = np.nonzero(ip == r)[0]
        if len(i) < 4: continue
        b = boya.par == r; oz, oy = cKDTree(boya.P[b]), boya.yan[b]; vr = lambda q, y, e: (lambda u, j: (u < e) & (oy[j] * y > -1))(*oz.query(q))      # öbür bacak karşı duvar sayılmaz
        for t in (.03, .05, .08, .12, .17, .23, .30): e = .22 * t + .003; vur[i] = np.maximum(vur[i], vr(c[i] + n[i] * t, yan[i], e)); ark[i] = np.maximum(ark[i], vr(c[i] - n[i] * t, yan[i], e))
    ters = ~ince & (vur > 0) & (ark < 1); n[ters] *= -1; yon[ters] *= -1; vur[ters] = 0; boya.N[ters[boya.yz]] *= -1      # tek kat duvar karşı duvara bakıyor: dışı öbür yanı
    E = np.sort(np.concatenate([F[:, [0, 1]], F[:, [1, 2]], F[:, [2, 0]]]), 1); T = np.tile(np.arange(len(F)), 3); o = np.lexsort(E.T); E, T = E[o], T[o]; es = (E[1:] == E[:-1]).all(1); x, y = T[1:][es], T[:-1][es]; m = ince[x] & ince[y] & ((n[x] * n[y]).sum(1) > .4)
    yama = parcalar(len(F), np.c_[x[m], y[m], y[m]]) if m.any() else np.arange(len(F)); top = lambda v: np.bincount(yama, v * A); ic = ince & (top(vur) / np.maximum(top(np.ones(len(F))), 1e-20) > .6)[yama]
    N = np.zeros_like(P); [np.add.at(N, F[:, j], n * A[:, None]) for j in range(3)]; N /= np.maximum(np.linalg.norm(N, axis=1), 1e-20)[:, None]; ort, alt = np.zeros(len(P), bool), np.zeros(len(P))      # alt: üstündeki kat sayısı (çeşitler tek kat)
    for i, j in enumerate(ag.query_ball_point(P + N * .035, .045)):       # üstü örtülü köşe; birlikte görünmeyen çeşit örtmez, çeşitlerden yalnız biri örtüyorsa atılmaz
        j = np.array(j, int); j = j[boya.par[j] != par[i]]
        if not len(j): continue
        d = boya.P[j] - P[i]; h = d @ N[i]; j = j[(h > .0005) & (boya.N[j] @ N[i] > .25) & (np.linalg.norm(d - h[:, None] * N[i], axis=1) < .008 + .25 * h)]; y = boya.kod[j]; j = j[(y >> 3 != kod[i] >> 3) | (y == 0) | (kod[i] == 0) | (y & kod[i] & 7 > 0)]; k = np.unique(boya.kod[j]); alt[i] = min(3, len(set(np.where(boya.kod[j] > 0, -1 - (boya.kod[j] >> 3), boya.par[j]).tolist()))); ort[i] = 0 in k or any(((kod[i] & 7 if kod[i] and kod[i] >> 3 == g else 3 if g == 1 else 7) & ~np.bitwise_or.reduce(k[k >> 3 == g] & 7, initial=0)) == 0 for g in np.unique(k >> 3))
    alt[F[serbest]] = 0; uz = np.full(len(P), 9.0)
    for r in np.unique(par):
        i = np.nonzero(par == r)[0]; b = i[~ort[i]]
        if len(b): uz[i] = cKDTree(P[b]).query(P[i])[0]
    kal = np.full(len(P), .04)                                           # gövdenin o yerdeki kalınlığı: içe çekilen köşe öbür yandan çıkmasın
    for r in np.unique(par):
        i = np.nonzero((par == r) & (alt > 0))[0]; b = boya.par == r
        if not len(i) or not b.any(): continue
        oz, on, oy = cKDTree(boya.P[b]), boya.N[b], boya.yan[b]
        for t in (.25, .18, .13, .09, .06, .04, .026, .016): u, j = oz.query(P[i] - N[i] * t); v = (u < .22 * t + .002) & ((on[j] * N[i]).sum(1) < .2) & (oy[j] * yk[i] > -1); kal[i[v]] = t
    return ~serbest & (ic | (uz[F] > .040).all(1)), alt, N, kal


def tas(T): k = T / max(1.4 - .4 * T, .4); return np.full(3, .121 * k)      # units_mat.js: renk = sahip · 1.4k / (1 + .4k), k = açıklık / .121


def uret(tur, kaynak, cikti, hedef):
    t0 = time.time(); yol = os.path.join(kaynak, f'unit_{tur}.kfp'); m, diz = oku(yol); u = m['units'][tur]; kurt = tur.startswith('wolf'); sev = 'lo' if kurt else 'hi'; o = f'{tur}.{sev}.'; al = lambda k: diz.get(o + k); boy0 = os.path.getsize(yol)
    ext = u[sev]['ext']; p16 = al('pos').reshape(-1, 3); F0 = al('idx').reshape(-1, 3).astype(int); n = len(p16); N = al('nrm').reshape(-1, 3) / 127.0; kod = al('kod') if al('kod') is not None else np.zeros(n, np.uint8); don = al('don') / 127.0 if al('don') is not None else np.zeros(n)
    _, ilk, kay = np.unique(np.c_[p16, kod], axis=0, return_index=True, return_inverse=True); kay = kay.ravel(); P = p16[ilk] / 32767 * ext; F = kay[F0]; d = (F[:, 0] != F[:, 1]) & (F[:, 1] != F[:, 2]) & (F[:, 0] != F[:, 2]); F, F0 = F[d], F0[d]
    if kurt: B = al('ext').reshape(-1, 4)[:, :1]; W = np.full((n, 1), 255)
    else: B, W = al('bnd').reshape(-1, 4), al('wgt').reshape(-1, 4)
    agir = [{int(b): w / 255 for b, w in zip(B[i], W[i]) if w} for i in ilk]; kemik = np.array([max(a, key=a.get) for a in agir]); onem = np.array([SIKI.get(u['bones'][b], 1.0) for b in kemik]); par = parcalar(len(P), F)
    boya, alt = None, 0; bilgi = {}
    if not kurt:
        boya = Boya(kaynak, tur, p16 / 32767 * ext, F0, N, al('uv').reshape(-1, 2) / 65535.0, don, par[kay], kod, kemik[kay], u['bones']); at, alt, iN, kal = gizli(P, F, kod[ilk], u['bones'], boya, kemik); F, F0 = F[~at], F0[~at]; yon = boya.yon[~at]; eski, par = par, parcalar(len(P), F)
        print(tur, 'görünmeyen', int(at.sum()), 'üçgen atıldı', flush=True)
        BW = {}
        for ad, say in KEMIK_SAY.items():
            w = np.array([[a.get(b, 0) for b in k] for k, a in ((sorted(a, key=a.get, reverse=True)[:say] + [-1] * (4 - min(say, len(a))), a) for a in agir)]); b = np.array([sorted(a, key=a.get, reverse=True)[:say] + [0] * (4 - min(say, len(a))) for a in agir]); w[w < .08] = 0; w = np.round(w / w.sum(1, keepdims=True) * 255).astype(int); w[:, 0] += 255 - w.sum(1); b[w == 0] = 0; BW[ad] = (b, w)
    s = Sade(P, F, F0, parcalar(n, F0), agir, onem); print(tur, 'kaynak', len(F), 'üçgen', len(P), 'köşe', f'{time.time() - t0:.1f} sn', flush=True)
    for ad in [k for k in ('lo', 'shade', 'far') if k in hedef]:
        s.kirinti(KIRINTI[ad]); sap = s.indir(hedef[ad]); K, S, sag = s.sonuc(); y = f'{tur}.{ad}.'
        p = p16[ilk].astype(float)
        if not kurt: p -= iN * (np.minimum(alt * np.clip(sap * PAY, .004, .025), kal * .3) / ext * 32767)[:, None]          # örtünün altındaki gövde sadeleşen örtüyü delmesin
        p = np.clip(np.round(p), -32767, 32767).astype(int)
        k3 = lambda k, e: al(k).reshape(-1, e)[S].reshape(-1, e)          # köşe başına yakın ağın kendi değeri
        diz_ = [('pos', np.int16, p[K].reshape(-1, 3)), ('nrm', np.int8, k3('nrm', 3)), ('kod', np.uint8, kod[S].reshape(-1, 1))]
        if kurt: diz_ += [('col', np.uint8, k3('col', 3)), ('ext', np.uint8, k3('ext', 4))]
        else: diz_ += [('bnd', np.uint8, BW[ad][0][K].reshape(-1, 4)), ('wgt', np.uint8, BW[ad][1][K].reshape(-1, 4))]
        if not kurt and ad != 'shade': diz_ += [('uv', np.uint16, k3('uv', 2))] + ([('don', np.uint8, k3('don', 1))] if al('don') is not None else [])
        if not kurt and ad == 'lo': C, X = boya.ver(K, S, P, N, eski, yon[sag]); diz_ += [('ext', np.uint8, np.c_[kemik[K].ravel(), X.reshape(-1, 3)]), ('col', np.uint8, np.round(srgb(C) * 255).astype(int).reshape(-1, 3))]
        q = np.concatenate([a for _, _, a in diz_], 1).astype(np.int64)
        if not kurt and ad == 'lo':                                    # yalnız rengi ayrı olan eş köşeler birleşir
            _, g = np.unique(q[:, :-3], axis=0, return_inverse=True); g = g.ravel()
            for j in (-3, -2, -1): q[:, j] = np.round(np.bincount(g, q[:, j]) / np.bincount(g))[g]
        _, i1, ters = np.unique(q, axis=0, return_index=True, return_inverse=True); sira = np.argsort(np.argsort(i1)); q = q[np.sort(i1)]; idx = sira[ters.ravel()]      # köşeler ilk kullanım sırasında
        for k in [k for k in diz if k.startswith(y)]: del diz[k]
        diz[y + 'idx'] = idx.astype(np.uint16); j = 0
        for k, tp, a in diz_: diz[y + k] = q[:, j:j + a.shape[1]].astype(tp); j += a.shape[1]
        u[ad] = dict(ext=ext, verts=len(q), tris=len(K)); bilgi[ad] = (len(K), len(q), f'{sap * 100:.1f} cm'); print(' ', ad, *bilgi[ad], f'{time.time() - t0:.1f} sn', flush=True)
    os.makedirs(cikti, exist_ok=True); y = os.path.join(cikti, f'unit_{tur}.kfp'); yaz(y, m, diz); print('UZAK', tur, bilgi, f'{boy0 / 1e6:.3f} → {os.path.getsize(y) / 1e6:.3f} MB', f'{time.time() - t0:.1f} sn', flush=True)


if __name__ == '__main__':
    sys.stdout.reconfigure(encoding='utf-8'); A = dict(x.split('=', 1) for x in sys.argv[1:] if '=' in x); K = A.get('kaynak', os.path.join(KOK, 'client', 'assets', 'fp'))
    for tur in [x for x in sys.argv[1:] if '=' not in x]: uret(tur, K, A.get('cikti', K), {k: int(A.get(k, v)) for k, v in OZEL.get(tur, HEDEF).items()})
