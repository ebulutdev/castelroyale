"""Kamplar (2×2 hücre) beş seviye: Atlı Kışlası, Okçu Kampı, Maden, Aşçı, İzci Kulesi, Oduncu, Sınır Karakolu.
Kaleyle aynı araçlar (orgu.py, kale.py), aynı ölçü: oyun metresi, asker 1,0 m. Ön yüz −Y; zemindeki eşya ±1,0 m'yi geçmez.
    import kamp; Y = kamp.kur('kamp_knight_3', kol, 'mavi', don=90)"""
import math
import numpy as np
import malzeme as M
import orgu as Q
import kale as K
import cevre as CV
import sarmasik as S
import kaya_kitapligi as KU
from orgu import Yapi, Delik, duz, yuvarlak, talus, or_, kose, kemer, kapi, mazgal, konsol, sira_blok, kulah, besik, kirma, kiris, kalaslar, direk, boru, flama, sancak, mesale, blok, eksen, sirt, _bez, _donel, _oz, toprak, doseme, fici, sandik, odun, kaya, ot, ot_ser, cit, kazik, civi
from kale import yuzler, kare, burc, burc_ust, pencere_ahsap, kalkancik, kalkan, _okluk, _ayakli_mesale, _mizraklik, _teker, _levha_kat, _baca
from cevre import cuval, saman, balya

KREM = np.array([.50, .455, .365])


def _siva():
    """Hımış dolgusu: açık kireç sıva, dipte ve saçak altında kir, ince çatlak"""
    b = M.Dugum('KI_siva'); on, iki, leke, z, yan, _ = _oz(b); r = (.66, .575, .44); g = b.gurultu(b.yer(), 30, 6, .66); i = b.gurultu(b.yer(), 3.2, 6, .62); c = b.renk(g, tuple(x * .80 for x in r), tuple(x * 1.06 for x in r)); c = b.renk(b.carp(b.ara(i, .44, .70), .55), c, (.36, .28, .175)); c = b.renk(b.carp(yan, .9), c, (.012, .010, .008))
    M._bitir(b, c, 0.0, .93, b.kabart(b.topla(g, b.carp(i, .8)), .007, .8), {**M.VARSAYILAN, 'kir': .3, 'asinma': 0, 'islak': 0}, r, .8); return b.m


Q.MAL['siva'] = _siva


# ================================================================ ortak parçalar
def yerlestir(Y, fn, x, y, don=0.0, s=1.0, z=0.0, *a, **k):
    """0,0'a çizen bir parçayı yerine taşır (çevre öbekleri, eşya)"""
    n = {m: len(b['V']) for m, b in Y.B.items()}; d0 = len(Y.D) if Y.D is not None else 0; eski = {q: getattr(Y, q, None) for q in ('ates', 'baca')}; Y.ates = []; i0 = len(Y.isik); fn(Y, *a, **k)
    r = math.radians(don); D = np.array([[math.cos(r), -math.sin(r), 0], [math.sin(r), math.cos(r), 0], [0, 0, 1]]); t = lambda V: (np.asarray(V, float) * s @ D.T + [x, y, z])
    for m, b in Y.B.items():
        for i in range(n.get(m, 0), len(b['V'])): b['V'][i] = t(b['V'][i]).astype(np.float32)
    if Y.D is not None: Y.D[d0:] = [(m, t(V).astype(np.float32), F, tur) for m, V, F, tur in Y.D[d0:]]
    yeni = [np.r_[t(p[:3]), [q * s for q in p[3:]]] for p in Y.ates]; Y.ates = list(eski['ates'] or []) + yeni; Y.isik[i0:] = [(t(p), g * s) for p, g in Y.isik[i0:]]
    if eski['baca'] is not None: Y.baca = eski['baca']


_P = lambda f: (lambda u, v, w=.018: f(np.array(float(u)), np.array(float(w)), np.array(float(v))))


def catki(Y, f, L, v0, v1, D=(), bos=(), ara=.40, capraz=True, orta=True, w=.016, en=.054):
    """Ahşap çatkı: dikmeler, kuşaklar, köşe payandaları; D pencere, bos açıklık"""
    P = _P(f); N = P(0, v1) - P(0, v0); T = [*D, *bos]
    def yatay(v):
        uc = [0.0] + [x for d in sorted(T, key=lambda d: d.u) if d.v0 - .02 < v < d.v1 + .02 for x in (d.u - d.g - .02, d.u + d.g + .02)] + [L]
        for a, b in zip(uc[::2], uc[1::2]):
            if b - a > .05: kiris(Y, P(a, v, w + .004), P(b, v, w + .004), en * .95, .034, ust=N, tur=1)
    yatay(v0 + .03); yatay(v1 - .03)
    if orta: yatay(v0 + (v1 - v0) * .52)
    n = max(1, round(L / ara)); us = [u for u in np.linspace(0, L, n + 1) if not any(abs(u - d.u) < d.g + .05 for d in T)]
    for u in us: kiris(Y, P(u, v0, w), P(u, v1, w), en, .046, ust=N, tur=1)
    if capraz and L > .5:
        for a, b in ((.03, min(L * .30, .34)), (L - .03, L - min(L * .30, .34))):
            if not any(min(a, b) - .03 < d.u + d.g and max(a, b) + .03 > d.u - d.g for d in T): kiris(Y, P(a, v0 + .05, w), P(b, v0 + (v1 - v0) * .50, w), .040, .030, ust=N, tur=1)
    for d in D: pencere_ahsap(Y, f, d)
    for d in bos:
        for s in (-1, 1): kiris(Y, P(d.u + s * (d.g + .02), d.v0, w + .006), P(d.u + s * (d.g + .02), d.v1 + .02, w + .006), .046, .052, ust=N, tur=1)
        kiris(Y, P(d.u - d.g - .06, d.v1 + .025, w + .010), P(d.u + d.g + .06, d.v1 + .025, w + .010), .056, .056, ust=N, tur=1)


def tahta(Y, f, L, v0, v1, D=(), bos=(), **k): kalaslar(Y, f, .01, L - .01, v0, v1, -.012, .082, .020, delik=[*D, *bos]); catki(Y, f, L, v0, v1, D, bos, **{'ara': .8, 'orta': False, **k})
def himis(Y, f, L, v0, v1, D=(), bos=(), **k): sirt(Y, f, 0, L, v0, v1, -.002, [*D, *bos], mat='siva'); catki(Y, f, L, v0, v1, D, bos, **k)


def alinlik(Y, f, L, z, H, tur='tahta', pen=True):
    """Beşik çatının üçgen duvarı"""
    P = _P(f); N = P(0, 1) - P(0, 0); h = L / 2
    if tur == 'tas': or_(Y, f, L, z, z + H, ust=lambda v: (h * (v - z) / H, L - h * (v - z) / H), sira=(.06, .09), en=(.08, .18))
    elif tur == 'himis': sirt(Y, f, 0, L, z, z + H, -.002, mat='siva', ust=lambda v: (h * (v - z) / H, L - h * (v - z) / H))
    else: kalaslar(Y, f, .02, L - .02, z, z + H, -.012, .080, .020, ust=lambda u: z + H * (1 - abs(u - h) / h) - .02)
    if tur != 'tas':
        for a, b in (((.02, z + .03), (L - .02, z + .03)), ((h, z), (h, z + H - .05)), ((h * .5, z + H * .45), (h * 1.5, z + H * .45))): kiris(Y, P(*a), P(*b), .046, .032, ust=N, tur=1)
    for s in (-1, 1): kiris(Y, P(h + s * (h + .06), z - .06 * H / h + .02, .030), P(h, z + H + .02, .030), .060, .030, ust=N, tur=1)          # rüzgâr tahtası
    if pen and L > .6: d = Delik(h, z + H * .12, z + H * .36, .055, kemer=False); pencere_ahsap(Y, f, d) if tur != 'tas' else None


def ev(Y, cx, cy, hx, hy, z0, z1, H, yon='x', duvar='tahta', pen=((), (), (), ()), bos=((), (), (), ()), sacak=.10, alin=None, mat=None, atla=(), pencere_alin=True):
    """Dört duvar + beşik çatı. yon: mahya yönü. → yüzler"""
    F = yuzler(cx, cy, hx, hy)
    if duvar == 'tas':
        kare(Y, cx, cy, hx, hy, z0, z1, [[*p, *b] for p, b in zip(pen, bos)], talus(.035, .30), akis=[(z1, .5, .6)], atla=atla, sira=(.070, .105), en=(.09, .21))
        for i, f in enumerate(F):
            for d in bos[i]: kemer(Y, f, d, kal=.058, derin=.11, dis=.014)
    else:
        for i, f in enumerate(F):
            if i not in atla: (himis if duvar == 'himis' else tahta)(Y, f, f.L, z0, z1, pen[i], bos[i])
    k = .07; besik(Y, cx, cy, hx + k * (yon == 'x'), hy + k * (yon == 'y'), z1 - .02, H, yon, sacak, mat=mat)
    for i in ((1, 3) if yon == 'x' else (0, 2)):
        if i not in atla: alinlik(Y, F[i], F[i].L, z1 - .02, H, alin or duvar, pencere_alin)
    return F


def temel(Y, cx, cy, hx, hy, h, bos=((), (), (), ())): kare(Y, cx, cy, hx + .02, hy + .02, -.10, h, [[Delik(d.u + .02, -.2, 9, d.g + .01, kemer=False, isik=None) for d in b] for b in bos], mat='moloz', kose_=False, sira=(.07, .10), en=(.10, .22))


def sundurma(Y, cx, cy, hx, hy, z, H, yon='x', n=3, sacak=.12, mat=None, arka=True, alin='tahta'):
    """Direkler üstünde açık çatı"""
    for s in (-1, 1):
        for i in range(n):
            t = -1 + 2 * i / (n - 1); x, y = (cx + t * hx, cy + s * hy) if yon == 'x' else (cx + s * hx, cy + t * hy); direk(Y, (x, y, -.08), (x, y, z), .040, .034, 1, 11); kaya(Y, x, y, .055)
            for q in ((-1, 1) if 0 < i < n - 1 else (1,) if i == 0 else (-1,)): d = np.array([q * .17, 0, 0]) if yon == 'x' else np.array([0, q * .17, 0]); kiris(Y, np.array([x, y, z - .20]), np.array([x, y, z - .02]) + d, .032, .032, tur=1)
        a, b = ((cx - hx - .06, cy + s * hy, z), (cx + hx + .06, cy + s * hy, z)) if yon == 'x' else ((cx + s * hx, cy - hy - .06, z), (cx + s * hx, cy + hy + .06, z)); kiris(Y, a, b, .060, .064, tur=1)
    for i in range(n): t = -1 + 2 * i / (n - 1); kiris(Y, *(((cx + t * hx, cy - hy, z), (cx + t * hx, cy + hy, z)) if yon == 'x' else ((cx - hx, cy + t * hy, z), (cx + hx, cy + t * hy, z))), .046, .052, tur=1)
    besik(Y, cx, cy, hx + .07 * (yon == 'x'), hy + .07 * (yon == 'y'), z + .02, H, yon, sacak, mat=mat); F = yuzler(cx, cy, hx, hy)
    for i in ((1, 3) if yon == 'x' else (0, 2)): alinlik(Y, F[i], F[i].L, z + .02, H, alin, False)
    if arka: f = F[2 if yon == 'x' else 3]; kalaslar(Y, f, .0, f.L, 0, z - .02, -.012, .085, .020); [kiris(Y, _P(f)(0, v), _P(f)(f.L, v), .045, .03, ust=(0, 0, 1), tur=1) for v in (.16, z * .62)]
    return F


# ---------------------------------------------------------------- bez: çizgili çadır, tente, büyük sancak
def _izgara(Y, P, C, m, n, kapali=False, at=None):
    """m satır × n sütun köşe ızgarası → kumaş; at(satır, sütun) True ise o göz boş"""
    i, j = np.meshgrid(np.arange(m - 1), np.arange(n if kapali else n - 1), indexing='ij'); k = (j + 1) % n; F = np.stack([i * n + j, i * n + k, (i + 1) * n + k, (i + 1) * n + j], -1).reshape(-1, 4)
    if at is not None: F = F[~at(i.ravel(), j.ravel())]
    _bez(Y, P, np.stack([P[:, 0] + P[:, 1], P[:, 2]], 1), C, F)


def pavyon(Y, x, y, R=.55, h=.52, H=.72, n=14, giris=-60.0, bayrak=True, ip=True):
    """Yuvarlak çizgili çadır: gergin dikişler, sarkan bez, dilimli saçak, toplanmış giriş perdesi"""
    e = .035; k = np.array([e, .25, .5, .75, 1 - e]); fr = np.tile(k, n); no = np.repeat(np.arange(n), 5); a = math.radians(giris) + math.pi / n + (no + fr) * 2 * math.pi / n; N = len(a); renk = np.where((no % 2 == 0)[:, None], Y.takim * 1.05, KREM); ters = np.where((no % 2 == 1)[:, None], Y.takim * 1.05, KREM); ic = np.sin(math.pi * fr)
    def kat(rz, C):
        P = np.concatenate([np.stack([x + r * np.cos(a), y + r * np.sin(a), z], 1) for r, z in rz]); return P, np.tile(C, (len(rz), 1))
    v = np.linspace(0, 1, 7); P, C = kat([(R * (1.05 - .05 * q) * (1 - .030 * ic) + .010 * np.sin(a * 23) * (1 - q), np.full(N, h * q)) for q in v], renk); _izgara(Y, P, C, 7, N, True, lambda i, j: (no[j] == n - 1) & (fr[j] < .97))
    t = np.linspace(0, 1, 13); Rs = R * 1.13; P, C = kat([(Rs * (1 - q) + .016 * q, h + .012 + H * q ** 1.38 - .042 * ic * np.sin(math.pi * q ** .8)) for q in t], renk); _izgara(Y, P, C, 13, N, True)
    P, C = kat([(np.full(N, Rs + .006), h + .014 - q * (.045 + .050 * ic)) for q in np.linspace(0, 1, 5)], ters); C[-N:] = Q.ALTIN; _izgara(Y, P, C, 5, N, True)
    for i in range(n):          # dikiş ipi
        b = math.radians(giris) + math.pi / n + i * 2 * math.pi / n; boru(Y, 'halat', [(x + (Rs * (1 - q) + .02) * math.cos(b), y + (Rs * (1 - q) + .02) * math.sin(b), h + .018 + H * q ** 1.38) for q in np.linspace(0, .96, 9)], .0045, 5)
        if ip and i % 2: g = (x + (Rs + .24) * math.cos(b), y + (Rs + .24) * math.sin(b)); boru(Y, 'halat', [(x + Rs * math.cos(b), y + Rs * math.sin(b), h + .01), (*(np.array([x + (Rs + .12) * math.cos(b), y + (Rs + .12) * math.sin(b)])), h * .5), (*g, .02)], .0045, 5); direk(Y, (*g, -.03), (g[0] + .02 * math.cos(b), g[1] + .02 * math.sin(b), .07), .010, .008, 1, 6)
    g0 = math.radians(giris)
    for s in (-1, 1): b = g0 + s * math.pi / n * .98; q = np.linspace(0, 1, 9); boru(Y, 'bez', np.stack([x + R * 1.03 * np.cos(b - s * .02 * np.sin(q * 5)), y + R * 1.03 * np.sin(b - s * .02 * np.sin(q * 5)), h * q], 1), .030 + .016 * np.abs(q - .42), 9)
    direk(Y, (x, y, 0), (x, y, h + H + .06), .022, .016, 1, 10); V, F = _donel(np.array([.034, .040, .018, .030, .012, .002]), np.array([-.05, .0, .02, .05, .08, .10]) + h + H, 14, (x, y)); Y.ekle('altin', V, F, V); sandik(Y, x, y + .12, .2, .14, .12, 20)
    if bayrak: flama(Y, (x, y, h + H + .06), boy=.34, en=.14, direk_boy=.34, yon=(1, -.25), faz=x * 5)


def tente(Y, a, b, d, z0, z1, n=6, sarkma=.045, direkler=True):
    """Duvardan öne gerilmiş çizgili bez. a, b: duvar hattı (x, y); d: öne çıkış (x, y)"""
    a, b, d = np.array(a, float), np.array(b, float), np.array(d, float); e = .03; k = np.array([e, .33, .67, 1 - e]); fr = np.tile(k, n); no = np.repeat(np.arange(n), 4); u = (no + fr) / n; N = len(u); C = np.where((no % 2 == 0)[:, None], Y.takim * 1.05, KREM); S = np.linspace(0, 1, 9); Pk, Ck = [], []
    for t in S: xy = a + (b - a) * u[:, None] + d * t; Pk.append(np.c_[xy, z0 + (z1 - z0) * t - sarkma * math.sin(math.pi * t) * (.6 + .4 * np.sin(math.pi * fr))]); Ck.append(C)
    for q in (.35, .7, 1.0): xy = a + (b - a) * u[:, None] + d * 1.004; Pk.append(np.c_[xy, z1 - q * (.030 + .055 * np.sin(math.pi * fr))]); Ck.append(C if q < 1 else np.tile(Q.ALTIN, (N, 1)))
    _izgara(Y, np.concatenate(Pk), np.concatenate(Ck), 12, N)
    if direkler:
        for p in (a + (b - a) * .02 + d, a + (b - a) * .98 + d): direk(Y, (*p, -.05), (*p, z1 + .03), .020, .017, 1, 9)
        kiris(Y, (*(a + d), z1 + .004), (*(b + d), z1 + .004), .026, .026, tur=1); kiris(Y, (*a, z0 + .006), (*b, z0 + .006), .030, .030, tur=1)


def bayrak_direk(Y, x, y, z, H, en=.62, boy=1.10, arma=None):
    """Karakolun uzaktan okunan büyük sancağı: kuşbakışı kameraya dönük"""
    r = math.sqrt(.5); X = np.array([r, r, 0]); direk(Y, (x, y, z - .1), (x, y, z + H), .042, .028, 1, 12); kz = z + H - .22
    for v in (z + .35, z + .9, kz): V, F = _donel(np.array([.036, .046, .046, .036]), np.array([-.02, -.018, .018, .02]) + v, 12, (x, y)); Y.ekle('demir', V, F, V)
    direk(Y, np.array([x, y, kz]) - X * (en / 2 + .11), np.array([x, y, kz]) + X * (en / 2 + .11), .020, .020, 1, 9)
    for s in (-1, 1): c = np.array([x, y, kz]) + X * s * (en / 2 + .12); V, F = _donel(np.array([.002, .026, .032, .026, .002]), np.array([-.032, -.02, 0, .02, .032]) + c[2], 10, c[:2]); Y.ekle('altin', V, F, V)
    f = eksen(np.array([x, y, kz - .03]) + np.array([r, -r, 0]) * .02, X, (r, -r, 0), (0, 0, 1)); sancak(Y, f, 0, 0, en, boy, .040, 1, arma); V, F = _donel(np.array([.030, .046, .020, .030, .038, .022, .001]), np.array([-.02, .02, .05, .08, .14, .22, .34]) + z + H, 12, (x, y)); Y.ekle('altin', V, F, V)


# ---------------------------------------------------------------- eşya
def kukla(Y, x, y, don=0.0, h=1.0):
    """Talim kuklası: saman gövde, miğfer, kalkan ve sallanan ağırlık"""
    a = math.radians(don); X = np.array([math.cos(a), math.sin(a), 0]); N = np.array([math.sin(a), -math.cos(a), 0]); o = np.array([x, y, 0.]); direk(Y, o - [0, 0, .06], o + [0, 0, h * .82], .028, .024, 1, 10); direk(Y, o - X * .27 + [0, 0, h * .64], o + X * .27 + [0, 0, h * .64], .018, .016, 0, 8)
    V, F = _donel(np.array([.02, .10, .122, .112, .098, .058, .028]) * h, np.array([.34, .36, .46, .58, .68, .745, .77]) * h, 18, (x, y)); Y.ekle('saman', V, F, V)
    for v, r in ((.41, .118), (.58, .118), (.74, .066)): t = np.linspace(0, 2 * math.pi, 19); boru(Y, 'halat', np.stack([x + r * h * np.cos(t), y + r * h * np.sin(t), 0 * t + v * h], 1), .007, 5)
    V, F = _donel(np.array([.004, .046, .060, .054, .030]) * h, np.array([.77, .785, .84, .89, .93]) * h, 14, (x, y)); Y.ekle('saman', V, F, V); V, F = _donel(np.array([.072, .070, .066, .050, .022, .001]) * h, np.array([.835, .85, .90, .945, .975, .985]) * h, 16, (x, y)); Y.ekle('demir', V, F, V)
    kalkancik(Y, eksen(o + X * .25 + N * .02 + [0, 0, h * .60], X, N, (0, 0, 1)), 0, 0, .115 * h, .02); c = o - X * .25; boru(Y, 'halat', [c + [0, 0, h * .63], c + [0, 0, h * .50]], .004, 5); V, F = _donel(np.array([.003, .040, .046, .030, .012]) * h, np.array([.36, .38, .43, .49, .51]) * h, 12, c[:2]); Y.ekle('kurk', V, F, V)


def siper(Y, x, y, don=0.0, en=.44, h=.62):
    """Okçu siperi: arkadan dayaklı kalın kalkan, ok yarığı"""
    a = math.radians(don); X = np.array([math.cos(a), math.sin(a), 0]); N = np.array([math.sin(a), -math.cos(a), 0]); Z = np.array([0, 0, .985]) - N * .17; f = eksen((np.array([x, y, 0]) - X * en / 2), X, N, Z); kalaslar(Y, f, 0, en, .01, h, 0, .085, .024, delik=[Delik(en / 2, h * .56, h * .80, .030, kemer=False)]); P = _P(f)
    for v in (.10, h * .48, h * .90): kiris(Y, P(-.01, v, .032), P(en + .01, v, .032), .040, .020, ust=Z, tur=1); civi(Y, [P(u, v, .044) for u in (.04, en / 2, en - .04)], N)
    for u in (.05, en - .05): kiris(Y, P(u, h * .82, -.01), P(u, .0, -.30), .030, .030, tur=1)
    for u, v in ((en * .22, h * .66), (en * .80, h * .30)): p = P(u, v, .02); direk(Y, p, p + N * .20 + [0, 0, .06], .0035, .0035, 2, 5)


def merdiven(Y, a, b, en=.20, n=None):
    """a dibi, b tepesi"""
    a, b = np.array(a, float), np.array(b, float); L = np.linalg.norm(b - a); d = (b - a) / L; yan = np.cross(d, [0, 0, 1]); yan /= np.linalg.norm(yan); n = n or int(L / .13)
    for s in (-1, 1): direk(Y, a + yan * s * en / 2, b + yan * s * en / 2 + d * .10, .017, .014, 1, 8)
    for i in range(n): p = a + d * L * (i + .6) / n; direk(Y, p - yan * (en / 2 + .02), p + yan * (en / 2 + .02), .011, .011, 0, 6)


def mangal(Y, x, y, h=.42, r=.10):
    """Ayaklı demir sepet, yanan odun"""
    for a in (.4, 2.5, 4.6): d = np.array([math.cos(a), math.sin(a), 0]); boru(Y, 'demir', [np.array([x, y, 0]) + d * r * 1.15, np.array([x, y, h * .55]) + d * r * .35, np.array([x, y, h]) + d * r], .010, 6)
    for q, v in ((.72, h - .07), (1.0, h + .02)): t = np.linspace(0, 2 * math.pi, 21); boru(Y, 'demir', np.stack([x + r * q * np.cos(t), y + r * q * np.sin(t), 0 * t + v], 1), .008, 6)
    V, F = _donel(np.array([.003, .045, .075, .070, .003]) * r / .10, np.array([-.08, -.07, -.02, .01, .025]) + h, 14, (x, y)); Y.ekle('kor', V, F, V)
    for a in (.2, 1.5, 2.8, 4.1, 5.3): direk(Y, (x + math.cos(a) * r * .8, y + math.sin(a) * r * .8, h - .02), (x - math.cos(a) * r * .3, y - math.sin(a) * r * .3, h + .09), .014, .011, 1, 7)
    Y.__dict__.setdefault('ates', []).append(np.array([x, y, h + .04, r * 2.4]))


def yalak(Y, x, y, don=0.0, L=.46):
    a = math.radians(don); f = eksen((x, y, 0), (math.cos(a), math.sin(a), 0), (math.sin(a), -math.cos(a), 0), (0, 0, 1)); P = _P(f)
    for s in (-1, 1): kiris(Y, P(-L / 2, .15, s * .085), P(L / 2, .15, s * .085), .13, .020, ust=f(np.array(0.), np.array(1.), np.array(0.)) - f(np.array(0.), np.array(0.), np.array(0.)), tur=1); kiris(Y, P(s * L / 2, .15, -.085), P(s * L / 2, .15, .085), .020, .13, tur=1); kiris(Y, P(s * L * .36, .0, -.10), P(s * L * .36, .12, -.05), .04, .04, tur=1); kiris(Y, P(s * L * .36, .0, .10), P(s * L * .36, .12, .05), .04, .04, tur=1)
    q = np.array([(-L / 2, -.08), (L / 2, -.08), (L / 2, .08), (-L / 2, .08)]); Y.ekle('kursun', f(q[:, 0], q[:, 1], np.full(4, .175)), [[0, 1, 2, 3]], np.stack([q[:, 0], q[:, 1], 0 * q[:, 0]], 1))


def masa(Y, x, y, don=0.0, L=.52, en=.24, h=.30, yemek=True):
    a = math.radians(don); X, W = np.array([math.cos(a), math.sin(a), 0]), np.array([-math.sin(a), math.cos(a), 0]); o = np.array([x, y, 0.])
    for i in range(3): kiris(Y, o - X * L / 2 + W * (i - 1) * en / 3 + [0, 0, h], o + X * L / 2 + W * (i - 1) * en / 3 + [0, 0, h], en / 3 - .004, .024, tur=0)
    for s in (-1, 1):
        for t in (-1, 1): kiris(Y, o + X * s * L * .40 + W * t * en * .46, o + X * s * L * .40 - W * t * en * .22 + [0, 0, h - .01], .028, .028, tur=1)
    if yemek:
        g = Y.r
        for i in range(4): c = o + X * L * (-.36 + .24 * i) + W * g.uniform(-.05, .05); r = g.uniform(.030, .046); V, F = _donel(r * np.array([.01, .8, 1.0, .82, .4, .01]), r * np.array([0, .05, .45, .85, 1.1, 1.18]) + h + .012, 12, c[:2]); Y.ekle('saman' if i % 2 else 'pas', V, F, V)


def et(Y, x, y, z, s=1.0):
    """Kirişe asılı but"""
    boru(Y, 'halat', [(x, y, z), (x, y, z - .07 * s)], .004, 5); V, F = _donel(np.array([.004, .016, .030, .046, .050, .034, .004]) * s, -np.array([.06, .08, .12, .17, .21, .25, .265]) * s + z, 10, (x, y)); Y.ekle('pas', V, F[:, ::-1], V, .35, .4)


def cevher(Y, x, y, R=.16, n=16, h=.12, z=0.0):
    """Cevher yığını: gri kaya, aralarında parlayan altın damar"""
    g = Y.r
    for i in range(n):
        a, q = g.random() * 6.283, g.random() ** .5; s = g.uniform(.028, .056); p = (x + math.cos(a) * q * R, y + math.sin(a) * q * R, z + h * (1 - q) * g.uniform(.5, 1)); D = np.linalg.qr(g.normal(size=(3, 3)))[0]; blok(Y, 'altin' if i % 3 == 0 else 'moloz', [(0, 0, 0)], [s * np.array([.8, .65, .6]) * g.uniform(.8, 1.2, 3)], eksen((p[0], p[1], p[2] + s * .4), *D), s * .16, (2, 2, 2), arka=True, puruz=s * .10, frek=16, oyna=.6)


def ray(Y, x, y0, y1, g=.11):
    for s in (-1, 1): kiris(Y, (x + s * g, y0, .034), (x + s * g, y1, .034), .020, .026, tur=1); kiris(Y, (x + s * g, y0, .050), (x + s * g, y1, .050), .016, .008, mat='demir')
    for y in np.arange(min(y0, y1) + .04, max(y0, y1), .13): kiris(Y, (x - g - .07, y, .010), (x + g + .07, y, .010), .050, .024, tur=int(Y.r.integers(3)))


def vagon(Y, x, y, dolu=True, z=.05):
    """Raylı cevher arabası"""
    a, b, h = .125, .17, .20
    for k in range(3):
        v = z + .09 + h * (k + .5) / 3; c = 1 + .10 * k
        for s in (-1, 1): kiris(Y, (x + s * a * c, y - b * c, v), (x + s * a * c, y + b * c, v), .012, h / 3 - .003, tur=0); kiris(Y, (x - a * c, y + s * b * c, v), (x + a * c, y + s * b * c, v), .012, h / 3 - .003, tur=0)
    kiris(Y, (x, y - b, z + .085), (x, y + b, z + .085), 2 * a, .018, tur=1)
    for s in (-1, 1):
        for t in (-1, 1): _teker(Y, np.array([x + s * .115, y + t * .095, z + .045]), .045); kiris(Y, (x + s * a * 1.02, y + t * b * 1.02, z + .08), (x + s * a * 1.22, y + t * b * 1.22, z + .09 + h), .016, .016, mat='demir')
    if dolu: cevher(Y, x, y, .13, 15, .07, z + .22)


def tomruk(Y, x, y, don, n=4, L=.62, r=.062):
    """Kabuklu tomruk istifi: kesik yüzleri öne bakar"""
    a = math.radians(don); d, q = np.array([math.cos(a), math.sin(a), 0]), np.array([-math.sin(a), math.cos(a), 0]); g = Y.r
    for k in range(n):
        for i in range(n - k):
            c = np.array([x, y, r + k * r * 1.70]) + q * (i - (n - k - 1) / 2) * r * 2.06 + d * g.normal() * .012; s = r * g.uniform(.86, 1.02); e = L / 2 * g.uniform(.95, 1.04); direk(Y, c - d * e, c + d * e, s, s * .96, 1, 13, egri=.004)
            for t in (-1, 1): f = eksen(c + d * t * (e + .002), q, d * t, (0, 0, 1)); w = np.linspace(0, 2 * math.pi, 15)[:-1]; V = np.vstack([f(np.zeros(1), np.zeros(1), np.zeros(1)), f(np.cos(w) * s * .88, 0 * w, np.sin(w) * s * .88)]); i_ = np.arange(14); Y.ekle('ahsap2', V, np.stack([0 * i_, 1 + i_, 1 + (i_ + 1) % 14, 1 + (i_ + 1) % 14], 1), V, dus='deri')
    for s in (-1, 1): p = np.array([x, y, 0]) + q * s * (n * r + .02); direk(Y, p + d * L * .28 - [0, 0, .05], p + d * L * .28 + [0, 0, r * 2.6], .018, .016, 0, 8); direk(Y, p - d * L * .28 - [0, 0, .05], p - d * L * .28 + [0, 0, r * 2.6], .018, .016, 0, 8)


def tezgah(Y, x, y, don=0.0):
    """Bıçkı tezgâhı: çatal ayaklar, üstünde yarım kesilmiş tomruk, iki kulplu testere, talaş"""
    a = math.radians(don); X, W = np.array([math.cos(a), math.sin(a), 0]), np.array([-math.sin(a), math.cos(a), 0]); o = np.array([x, y, 0.])
    for s in (-.20, .20): [direk(Y, o + X * s + W * t * .15 - [0, 0, .03], o + X * s - W * t * .10 + [0, 0, .42], .019, .016, 1, 8) for t in (-1, 1)]
    kiris(Y, o - X * .22 + [0, 0, .14], o + X * .22 + [0, 0, .14], .028, .028, tur=1); direk(Y, o - X * .36 + [0, 0, .345], o + X * .34 + [0, 0, .345], .058, .054, 1, 13); c = o + X * .04; P = np.array([c + W * t + [0, 0, .40 + z] for t, z in ((-.26, .0), (.26, .0), (.26, .055), (-.26, .055))]); P2 = np.vstack([P + X * .003, P - X * .003])
    Y.ekle('kursun', P2, [[0, 1, 2, 3], [7, 6, 5, 4], [0, 4, 5, 1], [2, 6, 7, 3]], P2, dus='kutu'); [direk(Y, c + W * t + [0, 0, .36], c + W * t + [0, 0, .53], .012, .012, 0, 7) for t in (-.27, .27)]; saman(Y, *(c + W * .02)[:2], .13, .11, .045, 260)


def kutukbalta(Y, x, y): direk(Y, (x, y, -.03), (x, y, .17), .085, .078, 1, 16); direk(Y, (x + .01, y, .16), (x + .15, y - .12, .34), .010, .009, 2, 7); blok(Y, 'demir', [(0, 0, 0)], [(.040, .007, .024)], eksen((x + .015, y - .005, .185), (.6, .5, .3), (.5, -.8, .1), (0, .1, 1)), .003, (1, 1, 1), arka=True, puruz=0, oyna=0)


def firin(Y, x, y, R=.30, don=-90.0):
    """Kubbeli taş fırın: ağzında kor"""
    f = yuvarlak((x, y), R); or_(Y, f, f.L, -.06, .20, 'moloz', halka=True, sira=(.06, .09), en=(.09, .17)); sira_blok(Y, f, f.L, .20, .035, .02, .09, en=(.1, .16)); t = np.linspace(0, math.pi / 2, 9); V, F = _donel(R * .94 * np.cos(t) + .001, .235 + R * .92 * np.sin(t), 26, (x, y)); Y.ekle('siva', V, F, V)
    a = math.radians(don); d = np.array([math.cos(a), math.sin(a), 0]); q = np.array([-d[1], d[0], 0]); g = eksen(np.array([x, y, .235]) + d * R * .80, q, d, (0, 0, 1)); w = np.linspace(0, math.pi, 8)
    for i in range(7): m = (w[i] + w[i + 1]) / 2; X_ = np.array([math.cos(m), 0, math.sin(m)]); T_ = np.array([-math.sin(m), 0, math.cos(m)]); e = lambda v: g(np.array(v[0]), np.array(v[1]), np.array(v[2])) - g(np.array(0.), np.array(0.), np.array(0.)); blok(Y, 'tas2', [(0, 0, 0)], [(.030, .055, .030)], eksen(g(np.array(math.cos(m) * .125), np.array(.03), np.array(math.sin(m) * .125)), e(X_), e((0, 1, 0)), e(T_)), .007, (1, 1, 1), arka=True, puruz=.003, oyna=.8)
    P = np.array([g(np.array(u), np.array(.062), np.array(v)) for u, v in [(-.095, 0), (.095, 0), (.095, .02), (.067, .072), (0, .098), (-.067, .072), (-.095, .02)]]); Y.ekle('kor', P, [[0, 1, 2, 3], [0, 3, 4, 5], [0, 5, 6, 6]], P, dus='deri'); Y.__dict__.setdefault('ates', []).append(np.array([*(np.array([x, y, .27]) + d * (R + .03)), .10])); K.kare(Y, *(np.array([x, y]) - d[:2] * R * .45), .06, .06, .235 + R * .7, .235 + R + .20, kose_=False, sira=(.05, .07), en=(.06, .1), mat='moloz')


def vinc(Y, x, y, h=1.25, don=0.0, kol=.42, yuk='kova'):
    """Çıkrıklı ağaç vinç"""
    a = math.radians(don); X, W = np.array([math.cos(a), math.sin(a), 0]), np.array([-math.sin(a), math.cos(a), 0]); o = np.array([x, y, 0.]); direk(Y, o - [0, 0, .08], o + [0, 0, h], .046, .038, 1, 12); uc = o + X * kol + [0, 0, h - .02]; kiris(Y, o - X * .18 + [0, 0, h - .08], uc, .054, .058, tur=1); kiris(Y, o + [0, 0, h * .58], o + X * kol * .62 + [0, 0, h - .09], .036, .040, tur=1)
    for s in (-1, 1): kiris(Y, o + W * s * .20 - [0, 0, .02], o + [0, 0, h * .42], .034, .034, tur=1)
    kiris(Y, o - X * .24 - [0, 0, .02], o + [0, 0, h * .42], .034, .034, tur=1); c = o - X * .02 + [0, 0, h * .30]; direk(Y, c - W * .16, c + W * .16, .036, .036, 0, 11); t = np.linspace(0, 2 * math.pi * 7, 120); boru(Y, 'halat', np.stack([c[0] + W[0] * (-.10 + .2 * t / t[-1]) + X[0] * .042 * np.cos(t), c[1] + W[1] * (-.10 + .2 * t / t[-1]) + X[1] * .042 * np.cos(t), c[2] + .042 * np.sin(t)], 1), .007, 5)
    for s in (-1, 1): [direk(Y, c + W * s * .17 - X * math.cos(q) * .09 - [0, 0, math.sin(q) * .09], c + W * s * .17 + X * math.cos(q) * .09 + [0, 0, math.sin(q) * .09], .008, .008, 2, 6) for q in (.4, 1.97)]
    al = .50 if yuk == 'tomruk' else .44; boru(Y, 'halat', [c + [0, 0, .04], o + X * .05 + [0, 0, h + .02], uc + [0, 0, .04], uc - [0, 0, h * al]], .006, 5); p = uc - [0, 0, h * al]
    if yuk == 'tomruk': direk(Y, p - W * .26 - [0, 0, .06], p + W * .26 - [0, 0, .06], .050, .046, 1, 12); [boru(Y, 'halat', [p + W * s * .12 + np.array([X[0] * math.cos(q) * .054, X[1] * math.cos(q) * .054, -.06 + math.sin(q) * .054]) for q in np.linspace(0, 6.3, 13)], .006, 5) for s in (-1, 1)]
    else: fici(Y, p[0], p[1], .062, .13, p[2] - .16); cevher(Y, p[0], p[1], .045, 7, .03, p[2] - .06)


def galeri(Y, x, y, k, z, H=.62, cati='kirma', bayrak=True, kalkanli=True, ust=.80):
    """Kule tepesindeki açık nöbet katı"""
    _levha_kat(Y, x, y, k, z + .03); [kiris(Y, (x - k * 1.02, y + t * k, z - .02), (x + k * 1.02, y + t * k, z - .02), .042, .045, tur=1) for t in (-.8, 0, .8)]
    for i, f in enumerate(yuzler(x, y, k, k)):
        P = _P(f); N = P(0, 1) - P(0, 0); L = 2 * k; kalaslar(Y, f, .01, L - .01, z + .02, z + .32, -.01, .076, .020)
        for v in (z + .04, z + .32): kiris(Y, P(0, v), P(L, v), .044, .034, ust=N, tur=1)
        kiris(Y, P(0, z - .02, -.02), P(0, z + ust, -.02), .048, .048, ust=N, tur=1); kiris(Y, P(0, z + ust - .02, -.02), P(L, z + ust - .02, -.02), .044, .044, ust=N, tur=1)
        for a, b in ((.02, .16), (L - .02, L - .16)): kiris(Y, P(a, z + ust - .17, -.02), P(b, z + ust - .04, -.02), .028, .028, ust=N, tur=1)
        if kalkanli and i < 2: kalkancik(Y, f, k, z + .18, .092, .034)
    if cati == 'kirma': kirma(Y, x, y, k - .02, k - .02, z + ust, H, .055, adim=.056)
    else: kulah(Y, (x, y), z + ust, k * 1.18, H, .14)
    if bayrak: flama(Y, (x, y, z + ust + H - .02), boy=.40, en=.16, direk_boy=.42, yon=(1, -.25))


def kutuk_ev(Y, cx, cy, hx, hy, z0, z1, bos=((), (), (), ()), r=.052):
    """Yatık tomruklardan ev; köşelerde uçlar taşar"""
    n = int((z1 - z0) / (r * 1.86))
    for i, f in enumerate(yuzler(cx, cy, hx, hy)):
        P = _P(f); L = f.L
        for k in range(n):
            v = z0 + r + k * r * 1.86 + (r * .93 if i % 2 else 0); uc = [-.085] + [x for d in sorted(bos[i], key=lambda d: d.u) if d.v0 - .02 < v < d.v1 + .02 for x in (d.u - d.g, d.u + d.g)] + [L + .085]
            for a, b in zip(uc[::2], uc[1::2]): q = r * Y.r.uniform(.92, 1.04); direk(Y, P(a, v, -r * .5), P(b, v, -r * .5), q, q * .97, int(Y.r.choice([0, 1, 1])), 11, egri=.003)
        for d in bos[i]:
            N = P(0, 1) - P(0, 0)
            if d.v0 > .1: pencere_ahsap(Y, f, d)
            else: [kiris(Y, P(d.u + s * (d.g + .015), 0, .02), P(d.u + s * (d.g + .015), d.v1 + .02, .02), .046, .05, ust=N, tur=1) for s in (-1, 1)]; kiris(Y, P(d.u - d.g - .06, d.v1 + .03, .024), P(d.u + d.g + .06, d.v1 + .03, .024), .06, .056, ust=N, tur=1); kapi(Y, f, d, w=-.03, kanat=1)


W_ = lambda *u, v=.42, h=.30, g=.068: [Delik(x, v, v + h, g, kemer=False) for x in u]
KP = lambda u, h=.98, g=.19: Delik(u, 0, h, g, cerceve=.05, isik=None)


def engel(Y, a, b, h=.36):
    """Mızrak dövüşü engeli: üstü yuvarlak sırıklı, iki yüzü çizgili bezle kaplı alçak perde"""
    a, b = np.array([*a, 0.]), np.array([*b, 0.]); L = np.linalg.norm(b - a); d = (b - a) / L; q = np.array([-d[1], d[0], 0]); n = max(2, round(L / .36) + 1)
    for i in range(n): c = a + (b - a) * i / (n - 1); direk(Y, c - [0, 0, .06], c + [0, 0, h + .05], .024, .021, 1, 9); V, F = _donel(np.array([.002, .026, .030, .002]), np.array([-.012, -.004, .012, .034]) + h + .05, 10, c[:2]); Y.ekle('altin', V, F, V)
    direk(Y, a - d * .05 + [0, 0, h], b + d * .05 + [0, 0, h], .020, .020, 0, 10); m = max(4, round(L / .10)); e = .03; k = np.array([e, .5, 1 - e]); u = (np.repeat(np.arange(m), 3) + np.tile(k, m)) / m; no = np.repeat(np.arange(m), 3); C = np.where((no % 2 == 0)[:, None], Y.takim * 1.05, KREM); S = np.linspace(0, 1, 6)
    for s in (-1, 1): P = np.concatenate([a + (b - a) * u[:, None] + q * s * (.021 + .022 * t + .010 * np.sin(u * L * 24)[:, None] * t) + np.array([0, 0, 1.]) * (h - .012 - (h - .07) * t - .020 * t * np.sin(math.pi * np.tile(k, m))[:, None]) for t in S]); CC = np.tile(C, (6, 1)); CC[-len(u):] = Q.ALTIN; _izgara(Y, P, CC, 6, len(u))


def turnuva_mizrak(Y, x, y, don=0.0, n=4, h=1.15):
    """Sehpada çizgili turnuva mızrakları: el siperli, ucu künt"""
    a = math.radians(don); d = np.array([math.cos(a), math.sin(a), 0]); q = np.array([-d[1], d[0], 0]); o = np.array([x, y, 0.]); g = (n - 1) * .11 / 2 + .07
    for s in (-1, 1): direk(Y, o + d * s * g - [0, 0, .05], o + d * s * g + [0, 0, .52], .020, .018, 1, 9)
    for z in (.18, .46): direk(Y, o - d * (g + .04) + [0, 0, z], o + d * (g + .04) + [0, 0, z], .014, .014, 1, 8)
    for i in range(n):
        p = o + d * (i - (n - 1) / 2) * .11 - q * .06; u = p + q * .10 + [0, 0, h * (1 + .04 * (i % 2))]; m, w = 26, 8; t = np.repeat(np.linspace(0, 1, m), w); al = np.tile(np.arange(w) / w * 2 * math.pi, m); r = .017 * (1 - .55 * t); e = u - p; e = e / np.linalg.norm(e); A = np.cross(e, [1, 0, 0]); A /= np.linalg.norm(A); B = np.cross(e, A); P = p + (u - p) * t[:, None] + (A * np.cos(al)[:, None] + B * np.sin(al)[:, None]) * r[:, None]; C = np.where((np.sin(t * 34 + al) > 0)[:, None], Y.takim * 1.1, KREM * 1.2); _izgara(Y, P, C, m, w, True)
        c = p + (u - p) * .26; V, F = _donel(np.array([.017, .040, .018]), np.array([-.05, .03, .035]) + c[2], 12, c[:2]); Y.ekle('altin', V, F, V); V, F = _donel(np.array([.008, .018, .020, .002]), np.array([-.01, .0, .03, .045]) + u[2], 9, u[:2]); Y.ekle('demir', V, F, V)


# ---------------------------------------------------------------- lonca armaları: (x, z, ölçek) → (altın, koyu) maske. Sancakta ve tabelada aynı
def arma_balta(x, z, s=1.0):
    a = np.zeros(np.shape(x), bool)
    for q in (-1, 1): c, k = math.cos(.62), q * math.sin(.62); t, e = (x * k + z * c) / s, q * (x * c - z * k) / s; a |= (np.abs(e) < .0085) & (np.abs(t) < .105) | (e > -.016) & (e < .046) & (np.abs(t - .068) < .016 + .42 * np.clip(e, 0, 1))
    return a, a & False


def arma_kazma(x, z, s=1.0):
    a = np.zeros(np.shape(x), bool)
    for q in (-1, 1): c, k = math.cos(.62), q * math.sin(.62); t, e = (x * k + z * c) / s, (x * c - z * k) / s; a |= (np.abs(e) < .0085) & (t > -.105) & (t < .088) | (np.abs(t - .084 + 5.5 * e * e) < .0125 * np.clip((.072 - np.abs(e)) / .03, 0, 1))
    return a, a & False


def arma_kazan(x, z, s=1.0):
    x, z = x / s, z / s; a = (np.hypot(x, z + .012) < .070) & (z < .004) | (np.abs(z - .014) < .010) & (np.abs(x) < .080) | (np.abs(np.abs(x) - .040) < .008) & (z < -.05) & (z > -.098)
    for q in (-.038, 0, .038): a |= (np.abs(x - q - .008 * np.sin(z * 90)) < .0065) & (z > .036) & (z < .090)
    return a, a & False


def arma_yay(x, z, s=1.0):
    x, z = x / s, z / s; r = np.hypot(x - .055, z); a = (np.abs(r - .105) < .0095) & (x < .022) | (np.abs(x - .020) < .0045) & (np.abs(z) < .098) | (np.abs(z) < .0070) & (np.abs(x) < .088) | (x < -.068) & (x > -.104) & (np.abs(z) < (x + .104) * .62) | (x > .062) & (x < .092) & (np.abs(np.abs(z) - (x - .062) * .7 - .004) < .007)
    return a, a & False


def tabela(Y, x, y, arma, h=1.0, s=.155):
    """Loncanın yol tabelası: direğe asılı yuvarlak tahta, üstünde altın arması; iki yüzü de okunur, kuşbakışında kameraya dönüktür"""
    r = math.sqrt(.5); X = np.array([r, r, 0]); N = np.array([r, -r, 0]); direk(Y, (x, y, -.06), (x, y, h), .032, .026, 1, 10); kiris(Y, np.array([x, y, h - .06]) - X * .08, np.array([x, y, h - .06]) + X * (s * 2 + .08), .036, .036, tur=1); kiris(Y, np.array([x, y, h - .30]), np.array([x, y, h - .08]) + X * .20, .026, .026, tur=1); c = np.array([x, y, h - .13 - s]) + X * (s + .06)
    for q in (-.6, .6): boru(Y, 'demir', [c + X * s * q + [0, 0, s * .80], c + X * s * q + [0, 0, s + .06]], .005, 5)
    n, m = 96, 40; T_ = np.linspace(0, 2 * math.pi, n + 1)[:-1]; q = np.linspace(.002, 1, m + 1); U, V = (np.cos(T_)[None] * q[:, None] * s).ravel(), (np.sin(T_)[None] * q[:, None] * s).ravel(); i, j = np.meshgrid(np.arange(m), np.arange(n), indexing='ij'); k = (j + 1) % n; F = np.stack([i * n + j, i * n + k, (i + 1) * n + k, (i + 1) * n + j], -1).reshape(-1, 4)
    for yn in (1, -1):
        C = np.tile(Y.takim * 1.05, (len(U), 1)); C[arma(U * yn, V, s / .135)[0]] = Q.ALTIN * 1.25; f = eksen(c, X * yn, N * yn, (0, 0, 1)); Y.ekle('bez', f(U, 0 * U + .014, V), F, np.stack([U, 0 * U, V], 1), .5, .5, uv=np.stack([U, V], 1), boya=C, dus=False)
        t = np.linspace(0, 2 * math.pi, 15)[:-1]; P = f(np.cos(t) * s, 0 * t + .014, np.sin(t) * s); i_ = np.arange(1, 13); Y.dus('bez', P, np.stack([0 * i_, i_, i_ + 1], 1), 'deri') if Y.D is not None else None
    t = np.linspace(0, 2 * math.pi, 33); boru(Y, 'ahsap1', eksen(c, X, N, (0, 0, 1))(np.cos(t) * s, 0 * t, np.sin(t) * s), .019, 8)


def topuz(Y, x, y, z, s=1.0):
    """Mahya ve direk ucundaki altın topuz"""
    V, F = _donel(np.array([.018, .030, .014, .034, .040, .026, .008, .001]) * s, np.array([-.03, .0, .025, .05, .075, .11, .15, .20]) * s + z, 10, (x, y)); Y.ekle('yaldiz', V, F, V)


def mahya_susu(Y, x0, x1, y, z, s, yon='x', tas=.10):
    """Ustalaşan loncanın çatısı: 4. seviyede uçlarda altın topuz, 5. seviyede yaldızlı mahya da eklenir"""
    P = lambda u: (u, y) if yon == 'x' else (y, u); [topuz(Y, *P(u), z + .02, 1.0 + .25 * (s > 4)) for u in (x0 - tas * .6, x1 + tas * .6)]
    if s > 4: boru(Y, 'yaldiz', [(*P(x0 + (x1 - x0) * q / 8), z + .012) for q in range(9)], .017, 7)


# ================================================================ Atlı Kışlası: armalı kapı cephesi, talim avlusu, mazgallı kule
def kilic_bez(x, z, s=1.0):
    """Kışla sancağının arması: çapraz iki kılıç (karakolun kulesinden ayrılsın diye)"""
    a = np.zeros(np.shape(x), bool)
    for q in (-1, 1):
        c, k = math.cos(.62), q * math.sin(.62); t, e = (x * k + z * c) / s, (x * c - z * k) / s; a |= (np.abs(e) < .0125 * np.clip((.112 - t) / .03, 0, 1)) & (t > -.060) | (np.abs(t + .058) < .010) & (np.abs(e) < .036) | (np.abs(e) < .0085) & (t > -.105) & (t <= -.05) | (np.hypot(e, t + .106) < .014)
    return a, a & False


def kilic_arma(Y, f, u, v, r=.115, w=.03, kol=None):
    """Kışlanın işareti: takım boyalı kalkanın arkasında çapraz iki kılıç. Kuşbakışında da okunsun diye iri"""
    P = _P(f); N = P(0, 1) - P(0, 0); k = kol or r * 1.95
    for s in (-1, 1):
        d = np.array([s * math.sin(.80), math.cos(.80)]); p = lambda t, e=0.0, w_=w: P(u + d[0] * t - d[1] * s * e, v + d[1] * t + abs(d[0]) * e * 1.0, w_)
        n_ = np.cross(p(1) - p(0), P(0, 0, 1) - P(0, 0, 0)); n_ = n_ / np.linalg.norm(n_); o = (P(0, 0, 1) - P(0, 0, 0)) * .008; A = np.array([p(-k * .52) - n_ * .021, p(-k * .52) + n_ * .021, p(k) + n_ * .019, p(k * 1.16), p(k) - n_ * .019]); V = np.vstack([A + o, A - o, [(A[0] + A[1]) / 2 + o * 1.9, p(k) + o * 1.9]])
        Y.ekle('bez', V, [[0, 10, 11, 4], [10, 1, 2, 11], [11, 2, 3, 3], [4, 11, 3, 3], [6, 5, 9, 7], [7, 9, 8, 8], [0, 4, 9, 5], [4, 3, 8, 9], [3, 2, 7, 8], [2, 1, 6, 7]], V, boya=(.62, .66, .70), dus='kutu')          # ağzı açık renk çelik: kuşbakışında çatının önünde seçilir
        g = n_ * .056; c = p(-k * .52); kiris(Y, c - g, c + g, .024, .022, mat='altin'); direk(Y, c, p(-k * .84), .012, .012, 2, 7); q = p(-k * .88); V, F = _donel(np.array([.002, .018, .022, .018, .002]), np.array([-.022, -.014, 0, .014, .022]) + q[2], 9, q[:2]); Y.ekle('altin', V, F, V)
    kalkancik(Y, f, u, v, r, w + .018); t = np.linspace(0, 2 * math.pi, 25); boru(Y, 'altin', f(u + np.cos(t) * r, 0 * t + w + .022, v + np.sin(t) * r), .010, 6)


def mazgalli_kat(Y, x, y, h, z, dis=.05, en=.150):
    """Kulenin taşan mazgallı tepesi → yarı en"""
    k = h + dis; [konsol(Y, f, f.L, z, dis, .115, .12, .024) for f in yuzler(x, y, h, h)]
    for f in yuzler(x, y, k, k): sira_blok(Y, f, f.L, z, .045, .012, .16); mazgal(Y, f, f.L, z + .045, .17, en, .10, 0, .085, .10)
    _levha_kat(Y, x, y, k - .02, z + .03); return k


def avlu(Y, a, b, s, kapi_ucu=False):
    """Talim avlusunun alçak duvarı: sivri kazık → kuru taş → mazgallı kesme taş"""
    a, b = np.array(a, float), np.array(b, float); L = float(np.linalg.norm(b - a)); e = (b - a) / L; g = Y.r
    if s == 1:
        n = round(L / .078)
        for i in range(n): c = a + e * L * (i + .5) / n; r = .033 + .006 * g.random(); direk(Y, (*c, -.06), (*c, .40 + .08 * g.random()), r, r * .92, int(g.choice([0, 0, 1, 2])), 9, sivri=.09)
        q = np.array([-e[1], e[0]]) * .042; kiris(Y, (*(a + q), .25), (*(b + q), .25), .038, .030, tur=1); return
    h, kal = (.27, .30, .33, .36)[s - 2], .055; d = np.array([e[1], -e[0]]); m = 'moloz' if s == 2 else 'tas'
    for o, y in ((a + d * kal, e), (b - d * kal, -e)): f = duz(o, y, L); or_(Y, f, L, -.08, h, m, sira=(.065, .095), en=(.09, .19))
    for o, y in ((a - d * kal, d), (b + d * kal, -d)): or_(Y, duz(o, y, kal * 2), kal * 2, -.08, h, m, sira=(.065, .095), en=(.09, .14))
    f = duz(a, e, L); sira_blok(Y, f, L, h, .035, kal + .015, kal * 2 + .03)
    if s >= 3: sade_dis = max(2, round(L / .20)); blok(Y, 'tas2', [((i + .5) * L / sade_dis, 0, h + .085) for i in range(sade_dis)], [(L / sade_dis * .30, kal * .92, .052)] * sade_dis, f, .009, (2, 1, 1), arka=True, puruz=.004, oyna=.5)


def avlu_ayak(Y, x, y, s):
    """Avlu kapısının iki yanındaki ayak: direkte flama, taşta altın topuz"""
    if s == 1: direk(Y, (x, y, -.06), (x, y, .66), .044, .040, 1, 11, sivri=.07); return
    h = (.44, .50, .54, .60)[s - 2]; F = kare(Y, x, y, .078, .078, -.08, h, kose_=False, sira=(.07, .10), en=(.08, .15), mat='moloz' if s == 2 else 'tas'); sira_blok(Y, duz((x - .078, y), (1, 0), .156), .156, h, .04, .10, .20, en=(.20, .21))
    if s >= 4: topuz(Y, x, y, h + .06, 1.15)
    elif s == 3: blok(Y, 'tas2', [(0, 0, 0)], [(.05, .05, .05)], eksen((x, y, h + .08), (1, 0, 0), (0, 1, 0), (0, 0, 1)), .018, (1, 1, 1), arka=True, puruz=.003, oyna=.5)


def heykel(Y, x, y, don, z, s=.40):
    """Kaidede altın atlı: komutan gözündeki atlının kendisi, şahlanmış anda donmuş"""
    from kfp import Kfp, BL
    A = Kfp('knight', kat='lo'); P = BL(A.kare('idle', .1)); a = math.radians(don); D = np.array([[math.cos(a), -math.sin(a), 0], [math.sin(a), math.cos(a), 0], [0, 0, 1]]); V = (P * s) @ D.T + [x, y, z]; F = A.F; Y.ekle('yaldiz', V, np.c_[F, F[:, 2]], V, dus=1100)


def knight(Y, s):
    """s: 1 kazıklı karargâh · 2 taş salon · 3 mazgallı kule · 4 iki katlı taş kışla · 5 çifte kuleli garnizon"""
    cx, cy, hx, hy = .16, .46, .72, .40; F0 = cy - hy; L = 2 * hx; bx, bh, by = .10, .29, -.02; u0 = bx - (cx - hx)          # salon; kapı cephesi; kulenin yeri
    z1 = (.98, 1.04, 1.08, 1.10, 1.14)[s - 1]; H = .56; zk = z1; tx, ty, h = -.70, .02, (0, 0, .235, .25, .25)[s - 1]; ah = Delik(1.16, 0, .74, .17, cerceve=.05, kemer=s > 1, isik=None)          # ahır gözü
    # salon
    if s == 1:
        temel(Y, cx, cy, hx, hy, .26, ((ah,), (), (), ())); F = ev(Y, cx, cy, hx, hy, .26, z1, H, 'x', 'himis', ((), W_(hy, v=.46, h=.28), (), ()), ((ah,), (), (), ()))
    else:
        pen = [Delik(hy, .46, .74, .055, cerceve=.045)]; F = kare(Y, cx, cy, hx, hy, -.10, z1, ([ah], pen, (), ()), talus(.035, .3), akis=[(z1, .5, .6)], mat='moloz' if s == 2 else 'tas'); kemer(Y, F[0], ah, kal=.058, derin=.11, dis=.014)
        if s in (2, 3): besik(Y, cx, cy, hx + .07, hy, z1 - .02, H, 'x', .10); [alinlik(Y, F[i], F[i].L, z1 - .02, H, 'himis') for i in (1, 3)]
        else:
            zk = z1 + (.50 if s == 4 else .54); k = .07
            if s == 4: [kiris(Y, (cx - hx + (i + .5) * L / 9, F0 + .1, z1 - .025), (cx - hx + (i + .5) * L / 9, F0 - .10, z1 - .025), .042, .048, tur=1) for i in range(9)]; ev(Y, cx, cy, hx + k, hy + k, z1, zk, H, 'x', 'himis', (W_(1.16, v=z1 + .15, h=.24), W_(hy + k, v=z1 + .15, h=.24), (), ()))
            else:          # üst kat da kesme taş; saçağın altında silme
                [sira_blok(Y, f, f.L, z1, .045, .02, .10) for f in F]; G = kare(Y, cx, cy, hx, hy, z1 + .045, zk, ([Delik(1.16, z1 + .17, z1 + .44, .060, cerceve=.045)], [Delik(u, z1 + .17, z1 + .44, .055, cerceve=.045) for u in (.24, .56)], (), ()), akis=[(zk, .4, .5)]); besik(Y, cx, cy, hx + .07, hy, zk - .02, .62, 'x', .10); [alinlik(Y, G[i], G[i].L, zk - .02, .62, 'tas') for i in (1, 3)]
    tepe = zk + H
    if s == 5: boru(Y, 'yaldiz', [(cx - hx + .02 + q * (L - .04) / 8, cy, zk + .632) for q in range(9)], .017, 7)
    P = _P(F[0]); g = ah.g - .015; kalaslar(Y, F[0], ah.u - g, ah.u + g, .03, .40, -.045, .075, .018); [kiris(Y, P(ah.u - g, v, -.018), P(ah.u + g, v, -.018), .034, .016, ust=(0, 0, 1), tur=1) for v in (.08, .36)]; kiris(Y, P(ah.u - g, .09, -.016), P(ah.u + g, .35, -.016), .030, .012, ust=(0, 0, 1), tur=1); saman(Y, cx - hx + ah.u, F0 + .18, .14, .14, .28, 380)
    # kapı cephesi: dik üçgen alınlıkta kılıçlı arma
    d = Delik(bh, 0, .84 if s < 4 else .90, .165 if s < 5 else .175, cerceve=.05, kemer=s > 1, isik=None); yy = (by + F0) / 2 - .09; hyb = F0 - yy + .02; zb = (z1 + .02, z1 + .06, z1 + .10, zk - .12, zk - .02)[s - 1]; Hb = (.50, .54, .56, .58, .60)[s - 1]
    if s == 1: temel(Y, bx, yy, bh, hyb, .26, ((d,), (), (), ())); B = ev(Y, bx, yy, bh, hyb, .26, zb, Hb, 'y', 'himis', bos=((d,), (), (), ()), atla=(2,), pencere_alin=False, sacak=.07)
    else:
        B = kare(Y, bx, yy, bh, hyb, -.10, zb, ([d], (), (), ()), talus(.035, .3), akis=[(zb, .5, .6)], atla=(2,), mat='moloz' if s == 2 else 'tas'); kemer(Y, B[0], d, kal=.066, derin=.12, dis=.018)
        besik(Y, bx, yy, bh, hyb + .06, zb - .02, Hb, 'y', .07); alinlik(Y, B[0], 2 * bh, zb - .02, Hb, 'himis' if s < 4 else 'tas', False)
    kapi(Y, B[0], d, w=-.05, kanat=2 if s > 1 else 1); w = .10 if s < 5 else .09; [kiris(Y, _P(B[0])(bh + q * .07, zb + Hb * .40, -.02), _P(B[0])(bh + q * .07, zb + Hb * .40, w + .01), .030, .030, tur=1) for q in (-1, 1)]; kilic_arma(Y, B[0], bh, zb + Hb * .36, (.135, .145, .150, .155, .165)[s - 1], w)
    if s >= 4: topuz(Y, bx, yy - hyb - .10, zb + Hb + .02, 1.3); topuz(Y, cx + hx + .14, cy, zk + (H if s == 4 else .62) + .02, 1.3)
    if s == 4: [sancak(Y, B[0], bh + q * .205, zb - .07, .13, .46, .045, 1 + q, kilic_bez) for q in (-1, 1)]
    if s in (2, 3): kalkancik(Y, F[0], .84, .80, .075, .02)
    sancak(Y, F[1], hy, 1.04, .22, .50, .05, 2, kilic_bez) if s == 3 else None
    if s >= 4: [sancak(Y, F[1], q, z1 - .02, .17, .56, .05 + .02, 2, kilic_bez) for q in (.16, .64)]
    # kapının iki yanında ince kuleler
    if s == 5: [K._kapi_kulesi(Y, bx + q * (bh + .055), yy - hyb + .01, .105, zb + .16, .52, q, True) for q in (-1, 1)]; tepe = zk + 1.0
    # kule
    if s == 1: bayrak_direk(Y, tx, ty + .02, 0, 1.72, .36, .80, kilic_bez)
    if s == 2:          # taş kaideli ahşap gözcü katı
        kare(Y, tx, ty, .21, .21, -.10, .72, sev=talus(.05, .34), mat='moloz', sira=(.07, .10), en=(.09, .18)); [direk(Y, (tx + a * .17, ty + b * .17, .66), (tx + a * .17, ty + b * .17, 1.30), .036, .032, 1, 10) for a in (-1, 1) for b in (-1, 1)]
        for f in yuzler(tx, ty, .17, .17): p = _P(f); kiris(Y, p(0, .76, 0), p(.34, 1.24, 0), .028, .024, tur=1); kiris(Y, p(.34, .76, 0), p(0, 1.24, 0), .028, .024, tur=1)
        for f in yuzler(tx, ty, .25, .25): p = _P(f); kalaslar(Y, f, .0, .50, 1.30, 1.56, -.01, .076, .020, ust=lambda u: 1.50 + .06 * (np.floor(np.asarray(u) / .076) % 2)); kiris(Y, p(0, 1.33), p(.5, 1.33), .044, .034, tur=1)
        _levha_kat(Y, tx, ty, .24, 1.32); kalkancik(Y, yuzler(tx, ty, .25, .25)[0], .25, 1.44, .085, .03); kalkancik(Y, yuzler(tx, ty, .25, .25)[1], .25, 1.44, .085, .03); bayrak_direk(Y, tx, ty, 1.32, 1.20, .36, .66, kilic_bez); tepe = max(tepe, 2.5)
    if s >= 3:
        zt = (1.62, 1.98, 2.06)[s - 3]; T = kare(Y, tx, ty, h, h, -.10, zt, ([Delik(h, .66, .90, .026, cerceve=.04)], [Delik(h, zt - .52, zt - .28, .026, cerceve=.04)], (), ()), talus(.055, .36), akis=[(zt, .8, .7)]); k = mazgalli_kat(Y, tx, ty, h, zt)
        if s >= 4: sira_blok(Y, T[0], 2 * h, 1.16, .042, .016, .08); sira_blok(Y, T[1], 2 * h, 1.16, .042, .016, .08); sancak(Y, T[0], h, zt - .16, .26, .66, .05, 1, kilic_bez)
        if s == 3: bayrak_direk(Y, tx, ty, zt + .03, 1.16, .38, .72, kilic_bez)
        if s == 4: bayrak_direk(Y, tx, ty, zt + .03, 1.24, .42, .80, kilic_bez)
        if s == 5:          # mazgalın içinden yükselen ikinci kat, sivri çatı
            q = .175; kare(Y, tx, ty, q, q, zt + .02, zt + .52, ([Delik(q, zt + .24, zt + .44, .034, cerceve=.03)], [Delik(q, zt + .24, zt + .44, .034, cerceve=.03)], (), ()), kose_=False, sira=(.06, .09), en=(.08, .15)); kirma(Y, tx, ty, q, q, zt + .50, .74, .065, adim=.054); topuz(Y, tx, ty, zt + 1.22, 1.3); flama(Y, (tx, ty, zt + 1.32), boy=.44, en=.18, direk_boy=.44, yon=(1, -.25))
        tepe = max(tepe, zt + 1.5)
    # talim avlusu: sol ve ön duvar, sağ ön açık
    yo, xs, kx = -.93, -.93, (-.20, .26); ust_y = ty - (h or .0) - (.02 if s > 2 else .18 if s == 1 else .24)
    avlu(Y, (xs, ust_y), (xs, yo), s); avlu(Y, (xs, yo), (kx[0] - .09, yo), s); [avlu_ayak(Y, x, yo, s) for x in kx]
    if s == 1: kiris(Y, (kx[0] - .05, yo, .58), (kx[1] + .05, yo, .58), .05, .045, tur=1)
    if s >= 2: avlu_ayak(Y, xs, yo, s)
    if s in (1, 2): engel(Y, (.44, yo + .01), (.94, yo + .01), .30)
    else: avlu(Y, (kx[1] + .09, yo), (.93, yo), s); avlu_ayak(Y, .93, yo, s)
    # talim ve silah düzeni
    kukla(Y, -.52, -.60, 30, .94); yerlestir(Y, lambda Y: balya(Y, 0, 0), .62, -.14, 8) if s < 5 else None; kilic_rafi(Y, *((.88, -.34, 62) if s < 5 else (.64, -.15, 0)), 4); _mizraklik(Y, .97, .71, 90) if s < 4 else None
    if s >= 2: kukla(Y, -.16, -.56, 10, .92); yerlestir(Y, lambda Y: balya(Y, 0, 0), .63, -.13, 14, .9, .115) if s < 5 else None
    if s >= 3: turnuva_mizrak(Y, -.72, -.40, 0, 3, .95)
    _ayakli_mesale(Y, kx[1] + .02, -.66); _ayakli_mesale(Y, kx[0] - .02, -.66) if s >= 4 else None          # ışık önden gelir: gece arma ve kapı okunur
    if s == 5:
        x, y = .56, -.56; blok(Y, 'tas2', [(0, 0, .05), (0, 0, .18)], [(.21, .15, .055), (.17, .11, .080)], eksen((x, y, 0), (.707, .707, 0), (-.707, .707, 0), (0, 0, 1)), .010, (2, 2, 1), arka=True, puruz=.003, oyna=.3); heykel(Y, x, y, -45, .262, .50)
    Y.tepe, Y.govde = tepe + .30, zk


def kilic_rafi(Y, x, y, don=0.0, n=4):
    """Silah rafı: yatık sehpada yan yana kılıçlar, üstünde kalkan"""
    a = math.radians(don); X, W = np.array([math.cos(a), math.sin(a), 0]), np.array([-math.sin(a), math.cos(a), 0]); o = np.array([x, y, 0.]); e = .055 * n
    for s in (-1, 1): direk(Y, o + X * s * e - W * .07 - [0, 0, .03], o + X * s * e + W * .05 + [0, 0, .46], .016, .015, 1, 8); direk(Y, o + X * s * e + W * .14 - [0, 0, .03], o + X * s * e + W * .04 + [0, 0, .40], .014, .013, 1, 7)
    for z, w in ((.10, -.055), (.38, .03)): kiris(Y, o - X * (e + .03) + W * w + [0, 0, z], o + X * (e + .03) + W * w + [0, 0, z], .034, .024, tur=1)
    for i in range(n):
        c = o + X * (i - (n - 1) / 2) * .095; p = lambda t: c + W * (-.085 + .125 * t / .46) + [0, 0, .06 + t]; kiris(Y, p(.02), p(.33), .026, .010, ust=W, mat='kursun'); kiris(Y, p(.33) - X * .040, p(.33) + X * .040, .018, .018, mat='altin'); direk(Y, p(.33), p(.42), .010, .010, 2, 7); V, F = _donel(np.array([.002, .014, .014, .002]), np.array([-.014, -.006, .006, .014]) + p(.435)[2], 8, p(.435)[:2]); Y.ekle('altin', V, F, V)


# ================================================================ Okçu Kampı: çadır, atış yeri, hedefler
def archer(Y, s):
    hedef = lambda x, y, d, b=1.0: yerlestir(Y, CV.p_ok, x, y, d, b)
    if s == 1: pavyon(Y, -.10, .26, .60, .54, .74, 14, -52); hedef(-.74, -.60, -14, 1.15); hedef(.74, -.34, 44, 1.15); siper(Y, .16, -.78, 10); yerlestir(Y, CV.p_sandik, .74, .42, 0, .75); Y.tepe, Y.govde = 1.8, 1.0; return
    if s == 2:
        F = sundurma(Y, -.06, .48, .80, .36, 1.12, .54, 'x', 3); masa(Y, -.42, .46, 0, .50, .22, .34, False); [direk(Y, (-.60 + .10 * i, .46, .36), (-.52 + .10 * i, .40, .36), .004, .004, 2, 5) for i in range(5)]; _okluk(Y, .22, .52, 0, 12); _okluk(Y, .38, .44, 0, 12); siper(Y, -.52, -.02, 4); siper(Y, .10, -.02, -4); hedef(-.76, -.70, -10, 1.15); hedef(.02, -.78, 6, 1.1); hedef(.76, -.44, 44, 1.15); flama(Y, (.72, .48, 1.66), boy=.44, en=.18, direk_boy=.46, yon=(1, -.25)); yerlestir(Y, CV.p_sandik, .84, .10, 40, .6); Y.tepe, Y.govde = 2.3, 1.2; return
    cx, cy, hx, hy = -.24, .40, .60, .44; z1 = 1.10; d = KP(.86, .92, .17)
    if s == 3: temel(Y, cx, cy, hx, hy, .30, ((d,), (), (), ())); F = ev(Y, cx, cy, hx, hy, .30, z1, .62, 'x', 'tahta', (W_(.32, v=.52), (), (), ()), ((d,), (), (), ()))
    else: F = kare(Y, cx, cy, hx, hy, -.10, z1, ([d, Delik(.32, .50, .76, .055, cerceve=.045)], (), (), ()), talus(.035, .3), akis=[(z1, .5, .6)]); kemer(Y, F[0], d, kal=.058, derin=.11, dis=.014); [kiris(Y, (cx - hx + (i + .5) * 2 * hx / 7, cy - hy + .1, z1 - .025), (cx - hx + (i + .5) * 2 * hx / 7, cy - hy - .10, z1 - .025), .042, .048, tur=1) for i in range(7)]; ev(Y, cx, cy, hx + .07, hy + .07, z1, z1 + .58, .66, 'x', 'himis', (W_(.30, 1.02, v=z1 + .17, h=.26), W_(hy + .07, v=z1 + .17, h=.26), (), ()))
    if s >= 4: mahya_susu(Y, cx - hx - .07, cx + hx - .12, cy, z1 + .58 + .66, s)
    if s == 5: burc(Y, -.86, .74, .175, -.12, 1.62, 200, talus(.05, .36), pen=[(-10, .70, .92, .024)], akis=[(1.62, .8, .7)]); burc_ust(Y, -.86, .74, .175, 1.62, .32, 200, H=.74, faz=.4, pen=3)
    kapi(Y, F[0], d, w=-.05 if s > 3 else -.03, kanat=1); tx, ty, h = .62, .56, .27 if s < 5 else .29; zt = (1.42, 1.92, 2.22)[s - 3]
    kare(Y, tx, ty, h, h, -.10, zt, ([Delik(h, .62, .86, .026, cerceve=.04)] + ([Delik(h, 1.30, 1.54, .026, cerceve=.04)] if s > 3 else []), [Delik(h, .80, 1.04, .026, cerceve=.04)] + ([Delik(h, 1.50, 1.74, .026, cerceve=.04)] if s > 4 else []), (), ()), talus(.05, .34), akis=[(zt, .7, .7)], mat='moloz' if s == 3 else 'tas'); K._payanda(Y, tx, ty, h, h + .09, zt + .01); galeri(Y, tx, ty, h + .09, zt + .02, .60 if s < 5 else .92, 'kirma' if s < 5 else 'kulah'); _okluk(Y, tx + .14, ty + .12, zt + .06, 9)
    if s >= 4: sancak(Y, yuzler(tx, ty, h, h)[1], h, zt - .10, .24, .56, .05, 1, arma_yay); mesale(Y, F[0], .60, .72)
    if s == 5: sancak(Y, F[0], .60, 1.0, .18, .42, .04, 2, arma_yay)
    tabela(Y, .60, -.97, arma_yay, 1.0 + .03 * s, .145); hedef(-.76, -.58, -12, 1.15); hedef(.80, -.36, 46, 1.15); siper(Y, -.16, -.62, 6); _okluk(Y, .30, -.30, 0, 12)
    if s >= 4: siper(Y, .40, -.78, -14); _okluk(Y, -.46, -.36, 0, 12)
    if s == 5: hedef(-.02, -.92, 4, 1.0); _ayakli_mesale(Y, -.88, -.18)
    Y.tepe, Y.govde = zt + 1.9, zt * .8


# ================================================================ Maden: kaya ağzı, ray, vinç, izabe ocağı
_kaya_ag = {}


def maden_kaya(Y, s):
    if s not in _kaya_ag:
        r, a, b, c = KU._rz, KU._ry, KU._rx, 1.0; L = [((-.12, .46, .46), (.62, .42, .54), r(6) @ b(-6)), ((-.70, .34, .26), (.26, .46, .36), r(20) @ a(10)), ((.46, .40, .32), (.32, .42, .42), r(-14) @ a(-9)), ((-.30, .52, .92), (.36, .30, .30), r(-14) @ a(12)), ((.16, .58, .98), (.32, .28, .34), r(22) @ a(-10)), ((-.12, .10, .80), (.52, .20, .17), b(8)), ((-.52, .02, .36), (.16, .18, .42), r(10)), ((.30, .02, .36), (.17, .18, .42), r(-10)), ((-.04, .62, 1.22), (.20, .18, .16), r(30) @ a(14))]
        oy = lambda P: np.maximum(np.maximum(np.abs(P[..., 0] + .11) - .24, P[..., 2] - .74), P[..., 1] - .42); V, F = KU.yuzey(KU.kayalar(L, .04, 11, .032, .036, oyuk=oy), (-1.12, -.32, -.10), (.98, 1.08, 1.52), .0150); _kaya_ag[s] = (V, F)
    V, F = _kaya_ag[s]; KU._ata(Y, V, F, ic=lambda V: KU.ss(.0, .34, V[:, 1]) * KU.ss(.28, .20, np.abs(V[:, 0] + .11)) * KU.ss(.78, .70, V[:, 2]))


def mine(Y, s):
    maden_kaya(Y, 0); x0, yk = -.11, -.20
    [ot(Y, x, y, 20, .11, .045, z) for x, y, z in ((-.40, .50, 1.20), (.20, .62, 1.30), (-.66, .30, .60), (.46, .36, .72))]; CV.yaprakli(Y, -.72, .52, .13, .13, 320, z=.56); KU.taslar(Y, [(-.92, -.10, .11), (.60, -.02, .10), (-.80, -.32, .07)], 7)
    # ağız
    if s <= 2:
        for x in (-.27, .27): direk(Y, (x0 + x, yk, -.06), (x0 + x * .92, yk, .80), .050, .044, 1, 12); direk(Y, (x0 + x, yk + .26, -.06), (x0 + x * .92, yk + .26, .78), .044, .040, 1, 11); kiris(Y, (x0 + x * .92, yk, .60), (x0 + x * .42, yk, .80), .040, .040, tur=1)
        direk(Y, (x0 - .40, yk, .83), (x0 + .40, yk, .83), .054, .050, 0, 12); direk(Y, (x0 - .34, yk + .26, .81), (x0 + .34, yk + .26, .81), .044, .042, 0, 11); kalaslar(Y, eksen((x0 - .36, yk - .10, .885), (1, 0, 0), (0, 0, 1), (0, 1, 0)), 0, .72, 0, .42, 0, .085, .022)
    else:
        f = duz((x0 - .48, yk - .02), (1, 0), .96, talus(.05, .4)); d = Delik(.48, 0, .82, .235, cerceve=.06, isik=None); zk = 1.02 if s < 5 else 1.16; or_(Y, f, .96, -.10, zk, delik=[d], akis=[(zk, .5, .7)]); kemer(Y, f, d, kal=.075, derin=.18, dis=.022); sira_blok(Y, f, .96, zk, .045, .03, .26)
        for q in (-1, 1): g = duz((x0 + .48, yk - .02), (0, 1), .26) if q > 0 else duz((x0 - .48, yk + .24), (0, -1), .26); or_(Y, g, .26, -.10, zk); kose(Y, x0 + q * .48, yk - .02, q, -1, -.10, zk, talus(.05, .4))
        [mesale(Y, f, u, .56) for u in (.10, .86)]; mazgal(Y, f, .96, zk + .045, .15, .150, .10, 0, .085, .09) if s == 5 else None; kalkan(Y, f, .48, zk - .17, .11) if s == 5 else None; [K._kapi_kulesi(Y, x0 + q * .53, yk + .06, .115, 1.34, .50, q, True) for q in (-1, 1)] if s == 5 else None; tabela(Y, .46, -.96, arma_kazma, 1.0 + .03 * s, .145)
    if s <= 2: Y.__dict__.setdefault('ates', []); K.Q.mesale(Y, duz((x0 + .22, yk - .05), (1, 0), .2), .05, .56, .06)
    ray(Y, x0, .30, -.96); vagon(Y, x0, -.56); cevher(Y, .50, -.62, .19, 24, .15); yerlestir(Y, lambda Y: (direk(Y, (0, 0, 0), (.10, .06, .40), .010, .009, 2, 7), boru(Y, 'demir', [(-.02, -.03, .36), (.095, .055, .405), (.21, .13, .36)], np.array([.004, .014, .004]), 6)), .28, -.44, 30)
    flama(Y, (-.05, .62, 1.30), boy=.44, en=.18, direk_boy=.56, yon=(1, -.25)); tepe = 2.3
    if s == 1: sandik(Y, -.66, -.62, .20, .15, .14, 14); fici(Y, -.86, -.56, .075, .20)
    if s >= 2: vinc(Y, .70, .06, 1.34, -110, .40)
    if s >= 2:          # cevher sundurması
        sundurma(Y, -.70, -.60, .24, .26, .74 + .04 * s, .34, 'y', 2, .08); cevher(Y, -.70, -.56, .17, 18, .14); sandik(Y, -.70, -.86, .18, .13, .12, 8)
    if s >= 4:                  # izabe ocağı
        h = 1.05 if s == 4 else 1.30; g = kare(Y, .66, .62, .25, .25, -.10, h, talus(.05, .3) and ((), (), (), ()), talus(.05, .3), akis=[(h, .5, .9)], mat='moloz'); [sira_blok(Y, q, q.L, h, .04, .02, .1) for q in g]; _baca(Y, .66, .62, h - .02, h + (.62 if s == 4 else .92), .115); firin(Y, .72, .26, .22, -60)
    if s >= 4:                  # kuyu başı: iki ayak, büyük makara; 5. seviyede çatısı ve altın topuzu
        for sx in (-1, 1): [direk(Y, (-.12 + sx * .34, .62 + q * .26, .95), (-.12 + sx * .12, .62 + q * .05, 2.10), .036, .030, 1, 10) for q in (-1, 1)]
        c = np.array([-.12, .62, 1.98]); t = np.linspace(0, 2 * math.pi, 33); boru(Y, 'ahsap0', np.stack([0 * t + c[0], c[1] + .20 * np.cos(t), c[2] + .20 * np.sin(t)], 1), .018, 8); [direk(Y, c, c + [0, .20 * math.cos(a), .20 * math.sin(a)], .010, .009, 1, 6) for a in np.arange(6) * math.pi / 3]; direk(Y, c - [.16, 0, 0], c + [.16, 0, 0], .020, .020, 0, 8); boru(Y, 'halat', [c + [0, -.20, 0], c + [0, -.22, -.95]], .008, 5); tepe = 2.75
    if s == 5: kirma(Y, -.12, .62, .26, .26, 2.20, .46, .07, adim=.056); topuz(Y, -.12, .62, 2.68, 1.2); tepe = 3.1
    Y.tepe, Y.govde = tepe, 1.2


# ================================================================ Aşçı: ocak başı, kazan, erzak
def cook(Y, s):
    cx, cy, hx, hy = -.08, .42, .78, .42; z1 = 1.10; ka = lambda x, y, b: yerlestir(Y, CV.p_ates, x, y, 0, b)
    if s <= 2:
        F = sundurma(Y, cx, cy, hx, hy, z1 + .04 * s, .58, 'x', 3, mat=None); masa(Y, -.34, .20, 0, .62, .26, .36); [et(Y, x, .30, z1 + .02, 1.25) for x in (.10, .26, .42, .56)]; [cuval(Y, x, y) for x, y in ((-.66, .62), (-.46, .66), (-.56, .50))]; fici(Y, .28, .62); fici(Y, .50, .60, .088, .23)
        if s == 2: kare(Y, .56, .70, .20, .14, -.10, .62, sira=(.06, .09), en=(.08, .16), mat='moloz'); _baca(Y, .56, .72, .55, 2.05, .11); f = duz((.40, .54), (1, 0), .32); Y.__dict__.setdefault('ates', []).append(np.array([.56, .52, .16, .12]))
        flama(Y, (cx - hx, cy, 1.70 + .04 * s), boy=.40, en=.16, direk_boy=.44, yon=(1, -.25)); tepe = 2.4
    else:
        d = KP(1.24, .94, .17); sv = Delik(.52, .40, .84, .26, kemer=False, isik=None)
        if s == 3: temel(Y, cx, cy, hx, hy, .32, ((d,), (), (), ())); F = ev(Y, cx, cy, hx, hy, .32, z1, .62, 'x', 'himis', ((), W_(hy, v=.50), (), ()), ((d, sv), (), (), ()))
        elif s == 4: F = kare(Y, cx, cy, hx, hy, -.10, z1, ([d, sv], [Delik(hy, .50, .76, .055, cerceve=.045)], (), ()), talus(.035, .3), akis=[(z1, .5, .6)])
        else: F = kare(Y, cx, cy, hx, hy, -.10, z1, ([d, sv], [Delik(hy, .50, .76, .055, cerceve=.045)], (), ()), talus(.035, .3), akis=[(z1, .5, .6)])
        if s >= 4: kemer(Y, F[0], d, kal=.058, derin=.11, dis=.014)
        if s >= 4: [kiris(Y, (cx - hx + (i + .5) * 2 * hx / 9, cy - hy + .1, z1 - .025), (cx - hx + (i + .5) * 2 * hx / 9, cy - hy - .10, z1 - .025), .042, .048, tur=1) for i in range(9)]; ev(Y, cx, cy, hx + .07, hy + .07, z1, z1 + .58, .68, 'x', 'himis', (W_(.30, .80, 1.36, v=z1 + .17, h=.26), W_(hy + .07, v=z1 + .17, h=.26), (), ()))
        kapi(Y, F[0], d, w=-.04, kanat=1); P = _P(F[0]); N = (0, 0, 1); kiris(Y, P(sv.u - sv.g - .06, sv.v0 - .02, .06), P(sv.u + sv.g + .06, sv.v0 - .02, .06), .16, .030, ust=N, tur=0)          # servis penceresi, tezgâh
        [et(Y, cx - hx + u, cy - hy + .05, sv.v1 + .03, 1.0) for u in (.36, .52, .68)]; tente(Y, (cx - hx + .16, cy - hy - .02), (cx - hx + .90, cy - hy - .02), (0, -.34), 1.02, .84, 6)
        for i in range(3): c = P(sv.u - .15 + .15 * i, sv.v0 + .005, .07); V, F_ = _donel(np.array([.01, .036, .044, .034, .01]), np.array([0, .004, .025, .05, .056]) + c[2], 12, c[:2]); Y.ekle('saman' if i != 1 else 'pas', V, F_, V)
        zt = z1 + (.62 if s < 4 else 1.26); _baca(Y, cx - hx + .24, cy + .16, z1 + .1, zt + .34, .105)
        if s >= 4: mahya_susu(Y, cx - hx - .07, cx + hx + .07, cy, zt, s)
        if s == 5:          # mutfak kulesi ve çatı penceresi
            x, y = .76, .78; burc(Y, x, y, .20, -.12, 1.78, 0, talus(.05, .34), pen=[(330, .95, 1.17, .026), (20, 1.38, 1.60, .026)], akis=[(1.78, .8, .7)]); f = yuvarlak((x, y), .20); [sira_blok(Y, f, f.L, v, .042, .016, .07, en=(.10, .16)) for v in (1.20, 1.78)]; kulah(Y, (x, y), 1.82, .225, .72, .06, adim=.054); topuz(Y, x, y, 2.52, 1.1)
            z = z1 + .58; ev(Y, cx + .12, cy - hy + .10, .20, .20, z + .10, z + .34, .25, 'y', 'himis', (W_(.20, v=z + .13, h=.20, g=.062), (), (), ()), atla=(2,), pencere_alin=False, sacak=.06); topuz(Y, cx + .12, cy - hy - .14, z + .59, .9)
        if s >= 4: firin(Y, .80, .04, .25, -58)
        flama(Y, (cx + hx - .02, cy, zt + .0), boy=.42, en=.17, direk_boy=.46, yon=(1, -.25)); sancak(Y, F[1], hy, 1.04, .22, .52, .05, 2, arma_kazan) if s >= 4 else None; tabela(Y, -.58, -.96, arma_kazan, 1.0 + .03 * s, .145); tepe = zt + .8
    ka(.22, -.56, 1.45); fici(Y, -.84, -.24); fici(Y, -.66, -.34, .088, .23); cuval(Y, -.88, -.50); cuval(Y, -.72, -.60, yatik=20); direk(Y, (-.30, -.86, .045), (.02, -.96, .045), .046, .044, 0, 12)
    if s >= 2: masa(Y, .74, -.62, 78, .46, .22, .28)
    if s >= 3: sandik(Y, -.46, -.62, .18, .14, .13, 16); fici(Y, -.92, .02, .08, .21)
    if s >= 5: ka(-.36, -.44, .95); _ayakli_mesale(Y, .90, -.94)
    Y.tepe, Y.govde = tepe, z1


# ================================================================ İzci Kulesi: yüksek göz, işaret ateşi
def scout(Y, s):
    x, y = -.06, .26; k = .36
    if s <= 2:
        zt = 1.55 if s == 1 else 1.90; z0 = 0.0
        if s == 2: z0 = .52; F = kare(Y, x, y, .44, .44, -.10, z0, sev=talus(.05, .3), mat='moloz'); [sira_blok(Y, f, f.L, z0, .04, .02, .12) for f in F]; _levha_kat(Y, x, y, .42, z0 + .02)
        a, b = (.46, .33) if s == 1 else (.38, .33); q = lambda i, t: np.array([x + (-1, 1, 1, -1)[i] * (a + (b - a) * t), y + (-1, -1, 1, 1)[i] * (a + (b - a) * t), z0 + (zt - z0) * t])
        for i in range(4):
            direk(Y, q(i, -.04), q(i, 1.0), .046, .038, 1, 12); j = (i + 1) % 4
            for t0, t1 in ((.06, .48), (.52, .94)): kiris(Y, q(i, t0), q(j, t1), .032, .026, tur=1); kiris(Y, q(j, t0), q(i, t1), .032, .026, tur=1)
            for t in (.50, .97): kiris(Y, q(i, t), q(j, t), .044, .040, tur=1)
        galeri(Y, x, y, k, zt + .02, .50, kalkanli=s > 1); merdiven(Y, (x + .10, y - .92, 0), (x + .06, y - k - .02, zt + .06), .20); tepe = zt + 2.0
    elif s in (3, 4):
        h = .36; zt = 1.62 if s == 3 else 2.05; d = KP(h, .86, .16); F = kare(Y, x, y, h, h, -.10, zt, ([d, Delik(h, 1.18, 1.42, .030, cerceve=.045)], [Delik(h, .72, .96, .026, cerceve=.04), Delik(h, 1.36, 1.60, .026, cerceve=.04)][:s - 2], (), ()), talus(.055, .36), akis=[(zt, .8, .7)]); kemer(Y, F[0], d, kal=.056, derin=.10, dis=.014); kapi(Y, F[0], d, w=-.05, kanat=1)
        if s == 3: K._payanda(Y, x, y, h, h + .10, zt + .01); galeri(Y, x, y, h + .10, zt + .02, .64); tepe = zt + 2.1
        else:
            k2 = h + .06; [konsol(Y, f, f.L, zt, .06, .115, .12, .024) for f in F]
            for f in yuzler(x, y, k2, k2): sira_blok(Y, f, f.L, zt, .045, .012, .18); mazgal(Y, f, f.L, zt + .045, .17, .150, .10, 0, .095, .11)
            _levha_kat(Y, x, y, k2 - .02, zt + .03); mangal(Y, x, y, zt + .40, .20); Y.ates[-1][3] = .62; flama(Y, (x - k2 + .04, y + k2 - .04, zt + .1), boy=.42, en=.17, direk_boy=.80, yon=(1, -.25)); sancak(Y, F[1], h, zt - .14, .24, .56, .05, 1); tepe = zt + 1.5
    else:
        R, zt = .40, 2.10; f = burc(Y, x, y, R, -.12, zt, 0, talus(.06, .4), pen=[(300, .95, 1.18, .028), (0, 1.40, 1.64, .028), (255, 1.55, 1.78, .028), (30, .66, .90, .028)], akis=[(zt, .9, .8)]); sira_blok(Y, yuvarlak((x, y), R), 2 * math.pi * R, 1.24, .042, .016, .08, en=(.12, .2)); burc_ust(Y, x, y, R, zt, .52, 300, H=1.16, pen=5); tepe = zt + 2.4
        g = duz((x - .26, y - R - .10), (1, 0), .52, talus(.04, .3)); d = KP(.26, .90, .16); or_(Y, g, .52, -.10, 1.10, delik=[d]); kemer(Y, g, d, kal=.056, derin=.10, dis=.014); kapi(Y, g, d, w=-.05, kanat=1)
        for q in (-1, 1): g2 = duz((x + .26, y - R - .10), (0, 1), .20) if q > 0 else duz((x - .26, y - R + .10), (0, -1), .20); or_(Y, g2, .20, -.10, 1.10); kose(Y, x + q * .26, y - R - .10, q, -1, -.10, 1.10, talus(.04, .3))
        besik(Y, x, y - R + .02, .26, .17, 1.08, .26, 'y', .05, adim=.05); alinlik(Y, duz((x - .26, y - R - .10), (1, 0), .52), .52, 1.08, .26, 'tas', False); mangal(Y, .68, .62, .78, .15); direk(Y, (.68, .62, 0), (.68, .62, .72), .036, .034, 1, 10); sancak(Y, eksen((x + R + .02, y, 0), (0, 1, 0), (1, 0, 0), (0, 0, 1)), 0, 1.20, .24, .52, .05, 1)
    # izci ocağı: küçük çadır, harita masası, erzak
    if s <= 3: yerlestir(Y, kucuk_cadir, .66, -.52, 24, 1.0)
    else: pavyon(Y, .66, -.50, .30, .36, .42, 10, -80, bayrak=False, ip=False)
    masa(Y, -.66, -.52, 12, .42, .26, .30, False); P = np.array([(-.82, -.62, .318), (-.50, -.56, .318), (-.54, -.40, .318), (-.84, -.46, .318)]); _bez(Y, P, P[:, :2], np.tile(KREM * 1.15, (4, 1)), np.array([[0, 1, 2, 3]])); [sandik(Y, *a) for a in ((-.84, -.12, .18, .14, .13, 20),)]; fici(Y, .74, .16, .078, .21) if s != 5 else None; _okluk(Y, -.80, .12, 0, 9); _ayakli_mesale(Y, .20, -.80)
    if s >= 3: _mizraklik(Y, -.84, .62, 90)
    Y.tepe, Y.govde = tepe, zt


def kucuk_cadir(Y, L=.62, en=.30, h=.46, n=5):
    """İki direkli çizgili er çadırı; ağzı −Y"""
    e = .04; k = np.array([e, .5, 1 - e]); fr = np.tile(k, n); no = np.repeat(np.arange(n), 3); v = (no + fr) / n; N = len(v); C = np.where((no % 2 == 0)[:, None], Y.takim * 1.05, KREM)
    for s in (-1, 1): S = np.linspace(0, 1, 7); P = np.concatenate([np.stack([np.full(N, s * en * (1 - t) * (1 - .10 * math.sin(math.pi * t))), -L / 2 + v * L, h * t - .028 * np.sin(math.pi * v) * t], 1) for t in S]); _izgara(Y, P, np.tile(C, (7, 1)), 7, N)
    a = np.array([(-en, L / 2, 0), (en, L / 2, 0), (0, L / 2, h), (0, L / 2, h)]); _bez(Y, a, a[:, [0, 2]], np.tile(KREM, (4, 1)), np.array([[0, 1, 2, 3]]))
    for s in (-1, 1): a = np.array([(s * en, -L / 2, 0), (s * en * .52, -L / 2 - .05, 0), (s * .02, -L / 2, h), (s * .03, -L / 2, h * .97)]); _bez(Y, a, a[:, [0, 2]], np.tile(KREM * .92, (4, 1)), np.array([[0, 1, 2, 3]]))
    for y in (-L / 2 - .01, L / 2 + .01): direk(Y, (0, y, -.04), (0, y, h + .09), .013, .011, 1, 8)
    for s in (-1, 1): [direk(Y, (s * (en + .02), y, -.03), (s * (en + .045), y, .05), .009, .008, 1, 6) for y in (-L / 2, 0, L / 2)]


# ================================================================ Oduncu: tomruk ev, bıçkı, istif
def cark(Y, x, y, z, R=.46, en=.16):
    """Bıçkıyı döndüren büyük ayak çarkı: iki kasnak, kollar, basamaklar; duvardan ayağa uzanan dingil"""
    for w in (x - en / 2, x + en / 2):
        for r, k in ((R, .024), (R * .80, .014)): t = np.linspace(0, 2 * math.pi, 33); boru(Y, 'ahsap0' if r == R else 'ahsap1', np.stack([0 * t + w, y + r * np.cos(t), z + r * np.sin(t)], 1), k, 7)
        for a in np.arange(4) * math.pi / 4 + .2: d = np.array([0, math.cos(a), math.sin(a)]) * R; kiris(Y, np.array([w, y, z]) - d, np.array([w, y, z]) + d, .034, .026, ust=(1, 0, 0), tur=1)
    for a in np.arange(18) * math.pi / 9: d = np.array([0, math.cos(a), math.sin(a)]); c = np.array([x, y, z]) + d * R * .90; kiris(Y, c - [en / 2, 0, 0], c + [en / 2, 0, 0], .080, .016, ust=np.cross(d, (1, 0, 0)), tur=2)
    direk(Y, (x - .22, y, z), (x + .20, y, z), .034, .034, 0, 11); [kiris(Y, (x + .17, y + s * .16, -.04), (x + .17, y, z + .03), .046, .046, tur=1) for s in (-1, 1)]


def lumber(Y, s):
    """s: 1 kulübe · 2 bacalı tomruk ev · 3 taş temel, bıçkı sundurması · 4 iki kat, tomruk vinci · 5 taş zemin katlı bıçkı hanı, büyük çark"""
    cx, cy, hx, hy = -.30, .40, .56, .42; z1 = (1.01, 1.04, 1.07, 1.10, 1.13)[s - 1]; z0 = 0.0 if s < 3 else .26; d = KP(.34, .88, .16); d.kemer = s == 5; w = W_(.84, v=.44, h=.26); H = .60; ust = z1
    if s in (3, 4): temel(Y, cx, cy, hx, hy, z0, ((d,), (), (), ()))
    if s < 5: kutuk_ev(Y, cx, cy, hx, hy, z0 - .02, z1, ((d, *w), W_(hy, v=.46, h=.26), (), ())); [kiris(Y, _P(f)(0, z1 - .035, -.05), _P(f)(f.L, z1 - .035, -.05), .105, .11, tur=1) for f in yuzler(cx, cy, hx, hy)]          # duvar kirişi: son tomrukla çatı arası kapanır
    else: F = kare(Y, cx, cy, hx, hy, -.10, z1, ([d, Delik(.84, .46, .74, .055, cerceve=.045)], [], (), ()), talus(.035, .3), akis=[(z1, .5, .6)], mat='moloz'); kemer(Y, F[0], d, kal=.058, derin=.11, dis=.014); kapi(Y, F[0], d, w=-.05, kanat=1)
    if s >= 4: ust = z1 + .52; [kiris(Y, (cx - hx + (i + .5) * 2 * hx / 7, cy - hy + .1, z1 + .0), (cx - hx + (i + .5) * 2 * hx / 7, cy - hy - .10, z1 + .0), .042, .048, tur=1) for i in range(7)]; ev(Y, cx, cy, hx + .07, hy + .07, z1 + .02, ust, H, 'x', 'tahta' if s == 4 else 'himis', (W_(.30, .92, v=z1 + .16, h=.24), W_(hy + .07, v=z1 + .16, h=.24), (), ()))
    else: besik(Y, cx, cy, hx + .10, hy + .03, z1 - .01, H, 'x', .12, mat='pedavra' if s == 1 else None); [alinlik(Y, F, F.L, z1 - .01, H, 'tahta') for F in (yuzler(cx, cy, hx + .02, hy + .03)[i] for i in (1, 3))]
    if s >= 2: _baca(Y, cx - .28, cy + .14, z1 + .1, ust + H + .26, .095 if s < 5 else .115)
    tepe = ust + H + .7; flama(Y, (cx + hx + .02, cy, ust + H - .04), boy=.40, en=.16, direk_boy=.46, yon=(1, -.25)) if s < 4 else mahya_susu(Y, cx - hx - .07, cx + hx + .07, cy, ust + H, s)
    if s == 5: dx, dy = cx + .28, cy - hy - .07; ev(Y, dx, dy + .16, .21, .19, ust + .10, ust + .34, .26, 'y', 'himis', (W_(.21, v=ust + .13, h=.20, g=.062), (), (), ()), atla=(2,), pencere_alin=False, sacak=.06); topuz(Y, dx, dy - .08, ust + .60, .9); flama(Y, (cx - hx + .02, cy, ust + H + .05), boy=.42, en=.17, direk_boy=.46, yon=(1, -.25))
    tomruk(Y, .68, .46 if s < 4 else .56, 90, min(4, 2 + (s + 1) // 2), .72, .066) if s < 5 else tomruk(Y, .78, -.34, 90, 3, .56, .062); kutukbalta(Y, -.70, -.40)
    if s == 1: tezgah(Y, .16, -.50, 14); odun(Y, -.72, -.78, 4, 5, .34, .030); [direk(Y, (.62 + .06 * i, -.74, .03), (.92, -.50 + .06 * i, .03), .028, .024, 1, 9) for i in range(3)]
    else:
        odun(Y, -.72, -.76, 4, 6, .36, .030); yerlestir(Y, CV.p_kereste, .66 if s < 4 else -.10, -.72 if s < 4 else -.82, 20 if s < 4 else 0, 1.0)
        if s == 2: tezgah(Y, .06, -.50, 10)
        else: sundurma(Y, .16, -.40, .36, .26, .92, .32, 'x', 2, .08, arka=False); tezgah(Y, .16, -.42, 0)
    if s == 4: vinc(Y, .84, -.12, 1.42, -150, .44, 'tomruk'); tomruk(Y, .72, -.66, 60, 2, .50, .058)
    if s == 5: cark(Y, .48, .44, .50); direk(Y, (.20, .44, .50), (.32, .44, .50), .040, .040, 0, 11)
    if s >= 3: Y.__dict__.setdefault('ates', []); _ayakli_mesale(Y, -.98, -.10)
    if s >= 3: tabela(Y, *((.56, -.94) if s == 3 else (.46, -.94)), arma_balta, 1.0 + .03 * s, .145)
    if s >= 4: sancak(Y, yuzler(cx, cy, hx + .07, hy + .07)[1], hy + .07 if s == 4 else hy + .28, z1 + .10 if s == 4 else ust - .06, .20, .46, .05, 1, arma_balta)
    Y.tepe, Y.govde = tepe, z1


def _asinmis(P, c, h):
    """Ayak basa basa ortası çukurlaşmış basamak"""
    P = P.copy(); P[..., 2] -= .010 * np.exp(-(P[..., 0] / .095) ** 2) * (P[..., 2] > 0); return P


# ================================================================ Sınır Karakolu: uzaktan okunan sancak, tahkimat
def outpost(Y, s):
    hm = (2.35, 2.45, 2.20, 2.30, 2.45)[s - 1]
    if s == 1:
        g = Y.r; n = 58; doseme(Y, -.62, .62, -.80, .62, lambda x, y: np.clip(1.1 - np.hypot(x, y) / .56, 0, 1) ** .4 + (np.abs(x) < .20) * (y < 0) * .9, 'moloz', (.10, .19), .026)
        for q in range(14): a = q * 6.283 / 14; kaya(Y, math.cos(a) * .17, math.sin(a) * .17 + .10, .052)
        for i in range(n):
            a = 2 * math.pi * i / n
            if abs((math.degrees(a) - 270 + 180) % 360 - 180) < 20: continue
            r = .037 + .006 * g.random(); q = .86; direk(Y, (q * math.cos(a), q * math.sin(a), -.06), ((q + .03) * math.cos(a), (q + .03) * math.sin(a), .56 + .13 * g.random()), r, r * .92, int(g.choice([0, 0, 1, 2])), 9, sivri=.09)
        for z in (.20, .42): t = np.radians(np.linspace(-69, 249, 24)); [kiris(Y, (.81 * math.cos(a), .81 * math.sin(a), z), (.81 * math.cos(b), .81 * math.sin(b), z), .036, .026, tur=1) for a, b in zip(t, t[1:])]
        for q in (-1, 1): direk(Y, (q * .32, -.82, -.06), (q * .32, -.82, .86), .046, .042, 1, 11, sivri=.07); _ayakli_mesale(Y, q * .50, -.98)
        z = .02; mangal(Y, .36, -.30, .40); sandik(Y, -.40, .28, .22, .16, .14, 30); fici(Y, -.48, -.10, .08, .21)
    elif s == 2:
        R = .84; z = .30; F = kare(Y, 0, 0, .46, .46, -.10, z, sev=talus(.05, .3), mat='moloz'); [sira_blok(Y, f, f.L, z, .04, .02, .14) for f in F]; _levha_kat(Y, 0, 0, .44, z + .02); blok(Y, 'tas2', [(0, -.56 - .13 * i, .19 - .10 * i) for i in range(2)], [(.22, .075, .055)] * 2, eksen((0, 0, 0), (1, 0, 0), (0, 1, 0), (0, 0, 1)), .01, (3, 1, 1), arka=True, puruz=.004, oyna=.6); g = Y.r
        for i, f in enumerate(yuzler(0, 0, R, R)):
            n = 20
            for q in range(n):
                u = (q + .5) * 2 * R / n
                if i == 0 and abs(u - R) < .28: continue
                r = .034 + .006 * g.random(); a = f(np.array(u), np.array(0.), np.array(-.06)); direk(Y, a, a + [0, 0, .62 + .12 * g.random()], r, r * .92, int(g.choice([0, 0, 1, 2])), 9, sivri=.09)
            for a, b in (((0, R - .28), (R + .28, 2 * R)) if i == 0 else ((0, 2 * R),)): kiris(Y, f(np.array(a), np.array(-.045), np.array(.38)), f(np.array(b), np.array(-.045), np.array(.38)), .040, .030, tur=1)
        for q in (-1, 1): direk(Y, (q * .28, -R, -.08), (q * .28, -R, .98), .044, .040, 1, 11, sivri=.06); _ayakli_mesale(Y, q * .46, -R - .12)
        kiris(Y, (-.36, -R, .86), (.36, -R, .86), .055, .05, tur=1); yerlestir(Y, kucuk_cadir, .60, .50, 180, .80); mangal(Y, .34, -.34, .40 + z - .3); sandik(Y, -.62, .52, .22, .16, .14, 12); fici(Y, -.64, .22, .08, .21)
    else:
        h = .74 if s < 5 else .72; z = (.58, .70, .84)[s - 3]; sev = talus(.06, .34); d = Delik(h, 0, z - .06, .20, cerceve=.05, isik=None); F = kare(Y, 0, 0, h, h, -.10, z, sev=sev, akis=[(z, .6, .8)], sira=(.08, .115), en=(.11, .25)); [konsol(Y, f, f.L, z, .045, .11, .09, .022) for f in F]; k = h + .045
        for i, f in enumerate(yuzler(0, 0, k, k)):
            if i == 0:
                for a, b in ((0, k - .22), (k + .22, 2 * k)): g_ = lambda u, w, v, a=a, f=f: f(u + a, w, v); sira_blok(Y, g_, b - a, z, .045, .012, .18); mazgal(Y, g_, b - a, z + .045, .16, .150, .10, 0, .095, .10)
            else: sira_blok(Y, f, f.L, z, .045, .012, .18); mazgal(Y, f, f.L, z + .045, .16, .150, .10, 0, .095, .10)
        _levha_kat(Y, 0, 0, k - .02, z + .02); m = round(z / .115); [blok(Y, 'tas2', [(0, -h - .06 - .080 * (m - i - .5), z * (i + .5) / m - .02)], [(.21, .080 * .62 + .02, z / m / 2 + .012)], eksen((0, 0, 0), (1, 0, 0), (0, 1, 0), (0, 0, 1)), .008, (3, 1, 1) if s < 5 else (9, 2, 1), arka=True, puruz=.004, oyna=.6, bic=None if s < 5 else _asinmis) for i in range(m)]
        sancak(Y, F[1], h, z - .02, .22, .44, .06, 1); mangal(Y, .42, -.40, z + .34, .10); mangal(Y, -.42, -.40, z + .34, .10); sandik(Y, -.44, .36, .22, .16, .14, 14, z + .04); fici(Y, .46, .20, .078, .20, z + .04)
        if s == 3: [flama(Y, (q * (k - .06), k - .06 if q < 0 else -k + .06, z + .1), boy=.32, en=.13, direk_boy=.60, yon=(1, -.25), faz=q) for q in (-1, 1)]
        kul = [(1, 1), (-1, -1)] if s == 4 else [(-1, 1), (1, 1), (1, -1), (-1, -1)] if s == 5 else []
        for i, (a, b) in enumerate(kul): r = .205 if s == 4 else .185; zz = z + (.62 if s == 4 else .56 if b > 0 else .34); burc(Y, a * h, b * h, r, -.12, zz, 315 if a > 0 else 225, sev, pen=[(0, z - .16, z + .02, .024)], akis=[(zz, .6, .7)]); burc_ust(Y, a * h, b * h, r, zz, .32, 315 if a > 0 else 225, H=.70, faz=i * 1.3, pen=3)
        for q in (-1, 1): _ayakli_mesale(Y, q * .34, -h - .30)
    bayrak_direk(Y, 0, .10, z, hm, .60 + .02 * s, 1.02 + .03 * s); Y.tepe, Y.govde = z + hm + .35, 1.1


# ================================================================ köklü bina: sarmaşık (kale.py yesil ile aynı düzen)
AHSAP = ('ahsap0', 'ahsap1', 'ahsap2')
KADEME = {2: dict(kaplama=.044, yas=.45, cicek=0.0, ucgen=900), 3: dict(kaplama=.112, yas=.58, cicek=.30, ucgen=2300), 4: dict(kaplama=.225, yas=.72, cicek=.55, ucgen=4300), 5: dict(kaplama=.335, yas=.85, cicek=.70, ucgen=7000)}
YESIL = {('outpost', 5): dict(kaplama=.345, yas=.85, cicek=.70, ucgen=6300), ('knight', 3): dict(kaplama=.070, yas=.58, cicek=.25, ucgen=1300), ('knight', 4): dict(kaplama=.120, yas=.72, cicek=.45, ucgen=2000), ('knight', 5): dict(kaplama=.170, yas=.85, cicek=.60, ucgen=2600), ('mine', 5): dict(kaplama=.30, yas=.85, cicek=.70, ucgen=4600), ('archer', 4): dict(kaplama=.18, yas=.72, cicek=.55, ucgen=3200), ('archer', 5): dict(kaplama=.20, yas=.85, cicek=.70, ucgen=3300), ('cook', 4): dict(kaplama=.19, yas=.72, cicek=.55, ucgen=3600), ('cook', 5): dict(kaplama=.24, yas=.85, cicek=.70, ucgen=4200)}          # kademeden ayrılan
TOHUM_SAY = {2: 3, 3: 5, 4: 7, 5: 12}          # genç kampta az bitki; üst kademe alttakinin tohumlarını korur
TAS_YAS = {4: .55, 5: .85}


def _yerlesim(t, s):
    """→ (cephe kutuları [(x, y, yarı en, yarı boy, üst sınır)], tohumlar, açık kalacak kutular, tırmandığı ek malzeme). Ön yüz −Y, haritada görünen yan +X"""
    u = s == 5
    if t == 'knight':          # bakımlı garnizon: sağ yan, köşeler ve kule dibi yeşerir; kapı, arma ve ahır gözü açık
        z1 = (1.04, 1.08, 1.10, 1.14)[s - 2]; B = [(.16, .46, .72, .40, z1 - .06), (.10, -.07, .29, .15, z1 - .10)] + ([(-.70, .02, .25, .25, .66 if s == 2 else 1.50)] if s > 1 else []) + ([(.16, .46, .72, .40, 1.58)] if u else [])
        T = [(.91, .72, .03, 1.2), (.91, .10, .03, .9), (-.98, .10, .03, 1.1), (.60, .89, .03, 1.1), (.86, .03, .03, .9), (-.40, .89, .03, 1.0), (-.72, .30, .03, 1.0), (.41, -.05, .03, .8), (-.58, .60, .03, 1.0), (.10, .89, .03, 1.0), (-.97, -.20, .03, .8), (.92, .46, .03, .8)]
        K_ = [(-.25, .37, -.6, -.10, -1, 3), (.40, .80, -.4, .20, -1, .86)]; ek = ()
    elif t == 'archer':
        if s == 2: return [(-.06, .48, .80, .36, .95)], [(.74, .10, .03, 1.2), (.72, .84, .03, 1.1), (-.86, .84, .03, 1.0)], [], AHSAP
        h = .29 if u else .27; zt = (1.42, 1.80, 2.16)[s - 3]
        B = [(-.24, .40, .60, .44, 1.0 if not u else 1.08), (.62, .56, h, h, zt - .30)] + ([(-.24, .40, .67, .51, 1.58)] if s > 3 else [])
        T = [(.62 + h + .03, .40, .03, 1.25), (-.80, -.06, .03, 1.1), (.70, .56 - h - .03, .03, 1.1), (.62 + h + .03, .80, .03, 1.0), (-.86, .55, .03, 1.0), (-.32, -.06, .03, .8), (-.30, .86, .03, 1.1), (.60, .86, .03, 1.0), (.34, -.03, .03, .8)]
        K_ = [(-.20, .24, -.5, .12, -1, 1.04)]; ek = AHSAP if s in (3, 5) else ()
    elif t == 'mine':          # kaya yamacı, taş ağız, ocak kulesi; tünelin ve fırının ağzı açık
        zk = 1.02 if s < 5 else 1.16; B = [(-.08, .38, .92, .62, 1.12)] + ([(-.11, -.08, .48, .14, zk - .02)] if s > 2 else []) + ([(.66, .62, .25, .25, .95 if s == 4 else 1.20)] if s > 3 else [])
        T = [(.92, .56, .03, 1.4), (-.66, -.10, .03, 1.3), (.42, -.18, .03, 1.35), (-1.0, .40, .03, 1.0), (.10, 1.0, .03, 1.0), (.50, .10, .62, 1.3), (-.60, .85, .03, 1.0), (.70, 1.0, .03, 1.0), (-.55, .20, .75, 1.2)]
        K_ = [(-.42, .20, -.9, .48, -1, .92)] + ([(.44, 1.02, -.15, .42, -1, .60)] if s > 3 else []); ek = ('kayalik',)
    elif t == 'cook':
        if s == 2: return [(.56, .70, .20, .14, .62), (-.08, .42, .78, .42, .85)], [(.78, .72, .03, 1.3), (.66, .02, .03, 1.0), (-.86, .82, .03, 1.0)], [(.36, .76, .2, .58, -1, 1)], AHSAP
        B = [(-.08, .42, .78, .42, 1.0 if not u else 1.08)] + ([(-.08, .42, .85, .49, 1.60)] if s > 3 else [])
        T = [(.72, .46, .03, 1.25), (-.86, -.02, .03, 1.1), (.06, -.03, .03, .9), (.72, .82, .03, 1.1), (-.88, .50, .03, 1.0), (.68, -.02 if s < 4 else .36, .03, 1.0), (-.30, .86, .03, 1.1), (.40, .86, .03, 1.0)]
        K_ = [(.14, .62, -.5, .12, -1, 1.06), (-.68, -.02, -.5, .12, .30, 1.14)] + ([(.50, 1.12, -.35, .32, -1, .60)] if s > 3 else []); ek = AHSAP if s in (3, 5) else ()
    elif t == 'scout':
        x, y = -.06, .26
        if s == 2: return [(x, y, .44, .44, .95)], [(.42, .06, .03, 1.2), (-.42, -.20, .03, 1.1), (.36, .70, .03, 1.0)], [(-.14, .24, -1, -.05, -1, 2)], AHSAP
        B = [(x, y, .36, .36, 1.22 if s == 3 else 1.92)] if s < 5 else [(x, y, .40, .40, 1.98), (x, -.17, .26, .10, .98)]; q = .33 if s < 5 else .37
        T = [(q, .10, .03, 1.45), (-.42, -.10, .03, 1.25), (q, .50, .03, 1.2), (.24, -.13, .03, 1.3), (-.46, .40, .03, 1.0), (-.06, .66, .03, 1.1), (-.34, -.26, .03, .8), (.20, .62, .03, 1.0)]
        K_ = [(-.27, .15, -.6, .02 if s < 5 else -.16, -1, .98)]; ek = ()
    elif t == 'lumber':
        z1 = .98 + .03 * s; B = [(-.30, .40, .56, .42, z1 - .08)] + ([(-.30, .40, .63, .49, z1 + .42)] if s > 3 else [])
        T = [(.30, .14, .03, 1.4), (-.84, -.05, .03, 1.2), (.20, -.05, .03, 1.2), (.30, .70, .03, 1.3), (-.40, .84, .03, 1.0), (-.24, -.05, .03, .8), (-.90, .62, .03, 1.0), (.10, .84, .03, 1.0)]
        K_ = [(-.75, -.29, -.5, .12, -1, 1.02)] + ([(.24, .80, -.1, .95, -1, 1.1)] if u else []); ek = AHSAP
    elif s == 2: return [(0, 0, .86, .86, .46)], [(.90, .34, .03, 1.2), (-.62, -.90, .03, 1.1), (.90, -.62, .03, 1.0)], [(-.34, .34, -1.2, -.6, -1, 1.2)], AHSAP
    else:                      # outpost 3–5: duvarlar konsola, burçlar pencere altına kadar; merdiven, mazgal ve sancak açık
        z, h = (.58, .70, .84)[s - 3], .74 if s < 5 else .72; kul = [] if s == 3 else [(1, 1), (-1, -1)] if s == 4 else [(-1, 1), (1, 1), (1, -1), (-1, -1)]
        B = [(0, 0, h, h, z - .05)] + [(a * h, b * h, .20, .20, z + (.47 if b > 0 else .25) + (.05 if s == 4 else 0)) for a, b in kul]
        T = [(h + .05, .40, .03, 1.25), (h + .16, -h - .06, .03, 1.1), (-h - .10, -h - .15, .03, 1.15), (-h - .05, -.10, .03, 1.1), (-.15, h + .05, .03, 1.1), (h + .10, h + .15, .03, 1.0), (-.36, -h - .05, .03, .8), (-h - .12, h + .12, .03, .9)]
        K_ = [(-.25, .25, -1.5, -.60, -1, 1.2)]; ek = ()
    return B, T, K_, ek


def yesil(Y, t, s):
    if s < 2: return
    B, T, K_, ek = _yerlesim(t, s); k = YESIL.get((t, s), KADEME[s]); Y.yas = TAS_YAS.get(s, 0.0) if t != 'lumber' else 0.0
    ic = .17 if t != 'mine' else 9.0; T = [(x, y, z, g * (.62 if (y > .80 or x < -.85 or (t == 'scout' and y > .58)) and t != 'outpost' else 1.0)) for x, y, z, g in T]          # haritada görünmeyen arka ve sol yüz daha yavaş yeşerir
    kabuk = lambda P, ust=9.0: np.any([(np.abs(P[:, 0] - x) < hx + .14) & (np.abs(P[:, 1] - y) < hy + .14) & ((np.abs(P[:, 0] - x) > hx - ic) | (np.abs(P[:, 1] - y) > hy - ic)) & (P[:, 2] < np.minimum(z, ust)) for x, y, hx, hy, z in B], 0)          # kutunun yalnız dış kabuğu: içerideki eşyaya tırmanmaz
    S.sarmasik(Y, T[:TOHUM_SAY[s]], izin=lambda P, N: kabuk(P, .50 if s == 2 else 9.0), kacin=K_, malzeme=S.TIRMANIR + ek, tohum=17, alan=None if (t, s) == ('outpost', 5) else (lambda P, N: kabuk(P)), **k)


# ================================================================ yer, kurucu
def yer(Y, tas):
    """Kampın altındaki çiğnenmiş meydan; tas=1: yıpranmış döşeme"""
    g = Y.r; R = .84; kut = lambda x, y: (np.maximum(np.abs(x) - R * .66, 0) ** 2.2 + np.maximum(np.abs(y) - R * .66, 0) ** 2.2) ** (1 / 2.2) - R * .34; toprak(Y, 0, 0, R + .40, R + .40, 2.4, n=90)
    doseme(Y, -1.3, 1.3, -1.35, 1.3, lambda x, y: np.clip(1.05 - np.maximum(kut(x, y), 0) / .22, 0, 1) * (.86 if tas else .10) * (.55 + .45 * (Q.gurultu(x, y, 0 * x, 1.6, 9, 2) > -.12)), 'tas' if tas else 'moloz', (.10, .19), .020)
    ot_ser(Y, lambda x, y: np.exp(-((kut(x, y) - .24) / .12) ** 2) * .6, 170, 1.45, (.06, .13))
    for _ in range(18): a, q = g.random() * 6.283, g.uniform(.5, 1.25); kaya(Y, math.cos(a) * q, math.sin(a) * q, g.uniform(.015, .045))


def p_siper(Y): siper(Y, .02, -.18, 122); siper(Y, .02, .22, 142, .36, .54); _okluk(Y, -.22, .02, 0, 10); ot(Y, -.34, -.06, 16, .10, .04)
def p_merdiven(Y):
    """Kuşatma merdivenleri: yerde istifli, biri sehpaya dayalı"""
    merdiven(Y, (-.40, -.10, .03), (.38, -.16, .03), .19); merdiven(Y, (-.38, .02, .06), (.40, .06, .07), .19); direk(Y, (.02, .24, -.04), (.02, .24, .46), .022, .018, 1, 9); merdiven(Y, (-.20, -.02, .02), (.06, .26, .66), .18); boru(Y, 'halat', [(-.30 + .05 * math.cos(t), -.28 + .05 * math.sin(t), .012 + .004 * t) for t in np.linspace(0, 19, 60)], .009, 5)
CV.PARCA.update(p_siper=p_siper, p_merdiven=p_merdiven)


YAPI = {'knight': knight, 'archer': archer, 'mine': mine, 'cook': cook, 'scout': scout, 'lumber': lumber, 'outpost': outpost}
ADLAR = [f'kamp_{t}_{i}' for t in YAPI for i in range(1, 6)]


def kur(ad, kol, takim='mavi', don=0.0, tohum=5, **_):
    """ad: kamp_<tür>_<seviye> ya da kamp_yer_1 (toprak), kamp_yer_2 (döşeme)"""
    t, s = ad.split('_')[1:]; Y = Yapi(ad, tohum + sum(map(ord, t)) + int(s), np.array(K.BEZ[takim])); Y.don = don; Y.kay = np.zeros(3); Y.cati = f'cati_{takim}'
    if t == 'yer': yer(Y, int(s) == 2)
    else:
        YAPI[t](Y, int(s)); g = Y.r
        for _ in range(9): a = g.random() * 6.283; q = g.uniform(.90, 1.04); ot(Y, math.cos(a) * q, math.sin(a) * q, 16, g.uniform(.06, .11), .04)
        yesil(Y, t, int(s))
    Y.nesne = Y.bitir(kol); return Y
