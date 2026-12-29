"""Zemin: beş kademeli yol yüzeyi (cevre.py y_y1a..y_y5c bunlarla kurulur), kamp ve kale zemini (kamp_yer_1..5, tower_1..5).
Kademe arttıkça toprak daralır, taş sıklaşır ve düzelir; en üstte derzde yosun, kenarda çiçek olur. Taşlar düzensiz çokgendir:
yol parçaları döndürülmeden üst üste biner, düz sıra ya da bordür olsaydı ek yeri okunurdu. Kuşbakışı (kus.py) ve komutan gözü (fp_yama.py) aynı modeli çizer."""
import math
import numpy as np
import malzeme as M
import orgu as Q
from orgu import ot, ot_ser, kaya

ss = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((np.asarray(x) - a) / (b - a), 0, 1))
gur = lambda x, y, olc=3.0, t=5: Q.gurultu(np.asarray(x, float), np.asarray(y, float), 0 * np.asarray(x, float), olc, t, 3)


# ================================================================ malzemeler
def _patika():
    """Ezilmiş toprak. Köşe sayıları: on = nem (tekerlek izi, derz), iki = yeşillenme (0 toprak, 1 yosunlu derz), leke = örtücülük (kenarda gürültüyle erir)"""
    b = M.Dugum('KI_patika'); on, iki, leke, *_ = Q._oz(b); a, i, t = b.gurultu(b.yer(), 2.6, 8, .64, .3), b.gurultu(b.yer(), 26, 7, .7), b.hucre(b.yer(), 17); tas = b.carp(b.ara(t, .20, .28, 1, 0), b.ara(b.hucre(b.yer(), 17, 'F1', 'Color'), .52, .60), b.ara(iki, .1, .6, 1, 0))
    c = b.renk(b.ara(a, .3, .7), (.120, .078, .036), (.290, .200, .102)); c = b.renk(b.carp(i, .45), c, (.090, .066, .028)); c = b.renk(b.carp(b.ara(b.gurultu(b.yer(), 6.5, 7, .7, .4), .50, .70), .55), c, (.105, .125, .028)); c = b.renk(b.carp(on, .72), c, (.078, .052, .026))
    c = b.renk(b.carp(iki, b.ara(b.gurultu(b.yer(), 7.5, 6, .7), .30, .56)), c, b.renk(i, (.040, .058, .012), (.105, .140, .030))); c = b.renk(tas, c, b.renk(i, (.30, .27, .22), (.55, .50, .41)))
    al = b.carp(b.ara(b.topla(b.topla(leke, b.carp(b.cikar(b.gurultu(b.yer(), 2.1, 6, .60), .5), .75)), b.carp(b.cikar(b.gurultu(b.yer((34, 34, 34)), 1.0, 4, .7), .5), .85)), .22, .95), .90); b.bsdf('Alpha', al)
    M._bitir(b, c, 0.0, .95, b.kabart(b.topla(b.topla(a, b.carp(i, .4)), b.carp(tas, .35)), .030, .9), {**M.VARSAYILAN, 'kir': 0, 'asinma': 0, 'islak': 0}, (.1, .1, .1), 1.0); return b.m


def _yoltas(r=(.315, .278, .212)):
    """Yol ve avlu taşı: üstü ayakla aşınmış, kenarı toprak tutmuş. on = taştan taşa ton, iki = yosun, leke = kenara yakınlık ve kir"""
    b = M.Dugum('KI_yoltas'); on, iki, leke, *_ = Q._oz(b); c, yz = M._tas_yuzu(b, r, on); n = b.gurultu(b.yer(), 9, 7, .68)
    c = b.renk(b.carp(b.ara(on, .55, .95), .45), c, (.205, .200, .180)); c = b.renk(b.carp(b.ara(on, .0, .25, 1, 0), .40), c, (.330, .255, .150))
    c = b.renk(b.carp(b.ara(leke, .0, .35, 1, 0), b.ara(n, .40, .66), .35), c, tuple(min(1, x * 1.40) for x in r)); c = b.renk(b.carp(leke, b.ara(n, .26, .60), .85), c, (.120, .092, .054))
    y = b.carp(b.ara(b.topla(b.carp(leke, .42), b.gurultu(b.yer(), 6.5, 7, .72)), .60, .84), iki); c = b.renk(y, c, b.renk(b.gurultu(b.yer(), 80, 3), (.040, .058, .014), (.100, .128, .034)))
    M._bitir(b, c, 0.0, b.sayi(y, .86, .95), b.kabart(yz, .0080, .95), {**M.VARSAYILAN, 'kir': 0, 'asinma': 0, 'islak': 0}, r, .95); return b.m


Q.MAL.update(patika=_patika, yoltas=_yoltas)


# ================================================================ yüzeyler
def patika(Y, leke, R, on=0.0, iki=0.0, n=84, z=.010, cukur=0.0):
    """Toprak örtüsü. leke(x, y) → örtücülük 0..1 · on, iki: sayı ya da işlev · R: yarı boy (x, y) · cukur: on = 1 olan yerin derinliği (m)"""
    U, V = np.meshgrid(np.linspace(-R[0], R[0], n + 1), np.linspace(-R[1], R[1], n + 1)); x, y = U.ravel(), V.ravel(); q = lambda f: np.clip(f(x, y), 0, 1) if callable(f) else np.full(len(x), f); k, o, g = q(leke), q(on), q(iki)
    i = np.arange((n + 1) * n).reshape(n, n + 1)[:, :-1].ravel(); F = np.stack([i, i + 1, i + n + 2, i + n + 1], 1); F = F[k[F].max(1) > .02]; P = np.stack([x, y, .0012 + ss(0, .7, k) * (z - .0012 + .0065 * Q.gurultu(x, y, 0 * x, 5, 7, 3) - cukur * o)], 1); Y.ekle('patika', P, F, P + Y.r.random(3) * 40, o, g, k, dus=False)


def _taslar(Y, C, R, h, pah, puruz, yosun, kir, mat, bombe):
    """C (n×2) merkez, R (n×m) açıya göre yarıçap, h (n) üst yüzün yüksekliği → tek seferde bütün taşlar"""
    g = Y.r; n, m = R.shape; t = np.arange(m) / m * 2 * math.pi; ct, st = np.cos(t), np.sin(t); pah = np.minimum(pah, R.min(1) * .5)[:, None]; hl = [R, R, R - pah * .30, R - pah, (R - pah) * .52]; zl = [np.full(n, -.014), h * .45, h * .86, h, h]; LK = (1.0, 1.0, .85, .42, .10)
    eg = g.normal(size=(n, 2)) * .022; to = g.random((n, 3)) * 40; ton, V, L = g.random(n), [], []
    for r, z, l in zip(hl, zl, LK): x, y = r * ct, r * st; ust = z[:, None] + (x * eg[:, :1] + y * eg[:, 1:]) * (z[:, None] > 0) + bombe * (1 - (r / np.maximum(R, 1e-6)) ** 2); V.append(np.stack([x, y, ust], -1)); L.append(np.full((n, m), l))
    V = np.concatenate([np.stack(V, 1).reshape(n, -1, 3), np.stack([0 * h, 0 * h, h + bombe], -1)[:, None]], 1); L = np.concatenate([np.stack(L, 1).reshape(n, -1), np.full((n, 1), .05)], 1); L = np.clip(L * (.55 + kir) + kir * .5 * g.random((n, 1)), 0, 1); W = V + np.concatenate([C, 0 * C[:, :1]], 1)[:, None]
    W[..., 2] += puruz * Q.gurultu(W[..., 0], W[..., 1], 0 * W[..., 0] + ton[:, None] * 9, 11, 3, 2) * (V[..., 2] > 0); K = len(hl); i, j = np.meshgrid(np.arange(K - 1), np.arange(m), indexing='ij'); k = (j + 1) % m; F = np.stack([i * m + j, i * m + k, (i + 1) * m + k, (i + 1) * m + j], -1).reshape(-1, 4)
    e = np.arange(0, m, 2); o = (K - 1) * m; F = np.vstack([F, np.stack([0 * e + K * m, o + e, o + (e + 1) % m, o + (e + 2) % m], 1)]); q = K * m + 1; F = (F[None] + np.arange(n)[:, None, None] * q).reshape(-1, 4); ys = np.clip((yosun(C[:, 0], C[:, 1]) if callable(yosun) else np.full(n, yosun)) * (.45 + 1.1 * g.random(n)), 0, 1)
    Y.ekle(mat, W.reshape(-1, 3), F, (W + to[:, None]).reshape(-1, 3), np.repeat(ton, q), np.repeat(ys, q), np.clip(L + .40 * ys[:, None], 0, 1).ravel(), dus=False)


def kaplama(Y, kutu, olas, boy=.17, derz=.012, kal=.018, oyna=.30, bos=0.0, en=1.0, pah=.010, puruz=.003, yosun=0.0, kir=.30, mat='yoltas', bombe=.003, m=28, keskin=13.0, bat=None):
    """Düzensiz taş kaplama: sırası rastgele kaydırılmış noktaların çokgenleri, köşesi yuvarlak. kutu: (x0, x1, y0, y1) · olas(x, y) → taş olma payı
    oyna: 0 düzgün sıra, .4 dağınık · bos: bu kadarı silinir, komşusu büyür (irili ufaklı) · en: taşın eni / boyu · bat(x, y) → 0..1: toprağa gömülme payı (kenar taşları yarı örtülür)"""
    g = Y.r; x0, x1, y0, y1 = kutu; dx, dy = boy * en, boy; a, b = np.meshgrid(np.arange(int((x1 - x0) / dx) + 3) - 1, np.arange(int((y1 - y0) / dy) + 3) - 1); P = np.stack([x0 + (a + g.random(a.shape[0])[:, None]) * dx, y0 + b * dy], -1).reshape(-1, 2) + g.normal(size=(a.size, 2)) * oyna * boy * .6
    P = P[g.random(len(P)) >= bos]; D = P[None] - P[:, None]; d = np.hypot(D[..., 0], D[..., 1]); np.fill_diagonal(d, 9e9); s = np.argsort(d, 1)[:, :14]; i = np.arange(len(P))[:, None]; tut = g.random(len(P)) < olas(P[:, 0], P[:, 1]); d, D = d[i, s][tut], D[i, s][tut]; P = P[tut]
    if not len(P): return P
    N = D / d[..., None]; H = np.maximum(d / 2 - derz / 2, .012); t = np.arange(m) / m * 2 * math.pi; q = np.maximum(N @ np.stack([np.cos(t), np.sin(t)]), 0) / H[..., None]; R = (q ** keskin).sum(1) ** (-1 / keskin); R = np.minimum(R, boy * 1.6) * (1 + .035 * Q.gurultu(P[:, :1] + np.cos(t) * R, P[:, 1:] + np.sin(t) * R, 0 * R, 14, 8, 2))
    _taslar(Y, P, R, kal * (.78 + .40 * g.random(len(P))) * (1 - (bat(P[:, 0], P[:, 1]) if bat else 0)), pah, puruz, yosun, kir, mat, bombe); return P


def cakil(Y, C, s, kir=.35, yosun=0.0):
    """Yuvarlanmış çakıl: C (n×2) yeri, s (n) yarıçapı"""
    g = Y.r; n = len(C); t = np.arange(10) / 10 * 2 * math.pi; f = g.random((n, 2)) * 6.283; R = np.asarray(s)[:, None] * (1 + .22 * np.cos(t + f[:, :1]) + .16 * np.cos(2 * t + f[:, 1:])); _taslar(Y, np.asarray(C), R, np.asarray(s) * .55, np.asarray(s) * .45, .001, yosun, kir, 'yoltas', .002)


def sac(g, n, sec, R):
    """R yarı boylu alana sec(x, y) olasılığıyla n nokta"""
    P = (g.random((n * 6, 2)) * 2 - 1) * R; return P[g.random(len(P)) < sec(P[:, 0], P[:, 1])][:n]


# ================================================================ yol: 5 kademe × 3 çeşit
CESIT = {'a': (.62, .62), 'b': (.68, .56), 'c': (.56, .68)}


def yol(Y, k, c):
    """Yolun tek parçası; 0,72 m arayla üst üste biner. Taşın bittiği yer her yönde dağınıktır"""
    import cevre as CV
    g = Y.r; rx, ry = CESIT[c]; T = int(g.integers(99)); ro = lambda x, y: np.hypot(np.asarray(x) / rx, np.asarray(y) / ry); dag = lambda x, y, a=.30: ro(x, y) + a * gur(x, y, 3.2, T)
    cevre_ = lambda n, a, b, boy, yay=.035, s=(10, 22): [ot(Y, math.cos(q) * r * rx, math.sin(q) * r * ry, int(g.integers(*s)), g.uniform(*boy), yay) for q, r in zip(g.random(n) * 6.283, g.uniform(a, b, n))]
    taban = lambda ic, dis: (lambda x, y: np.clip((dis - ro(x, y)) / (dis - ic), 0, 1) * 1.18)
    if k == 1:          # ezilmiş toprak: birbirini kesen teker izleri (yönü belli olmaz)
        iz = [(g.random() * math.pi, g.uniform(-.16, .16), g.uniform(-.9, .9)) for _ in range(3)]
        def teker(x, y): o = 0; return np.clip(np.max([np.exp(-((np.abs(-math.sin(a) * x + math.cos(a) * y - s + e * (math.cos(a) * x + math.sin(a) * y) ** 2 * .5) - .15) / .035) ** 2) for a, s, e in iz], 0) * (.55 + .45 * gur(x, y, 6, T)) * ss(1.05, .55, ro(x, y)), 0, 1)
        patika(Y, taban(.52, 1.36), (rx * 1.45, ry * 1.45), on=teker, cukur=.010); cakil(Y, sac(g, 26, lambda x, y: ss(1.1, .3, ro(x, y)), .7), g.uniform(.006, .016, 26)); cevre_(15, .80, 1.22, (.05, .11))
    elif k == 2:          # çakıl serili, yarı gömülü küçük taş
        patika(Y, taban(.46, 1.24), (rx * 1.4, ry * 1.4), on=lambda x, y: .35 * ss(-.2, .5, gur(x, y, 4, T))); s = sac(g, 330, lambda x, y: ss(1.0, .55, dag(x, y)) * (.35 + .65 * ss(-.35, .35, gur(x, y, 5, T + 1))), .75); cakil(Y, s, .007 + .013 * g.random(len(s)) ** 2)
        s = sac(g, 26, lambda x, y: ss(1.02, .6, dag(x, y)), .7); cakil(Y, s, g.uniform(.022, .044, len(s)), .45); cevre_(18, .74, 1.18, (.05, .11)); cevre_(4, .1, .6, (.03, .05), .015, (6, 11))
    elif k == 3:          # seyrek yassı taş, arası toprak
        patika(Y, taban(.42, 1.18), (rx * 1.35, ry * 1.35), on=.25, iki=lambda x, y: .30 + .35 * gur(x, y, 3, T)); kaplama(Y, (-.72, .72, -.76, .76), lambda x, y: .74 * ss(1.0, .70, dag(x, y)), .205, .050, .018, .34, .10, 1.1, pah=.012, yosun=.30, kir=.45, bat=lambda x, y: .75 * ss(.62, 1.02, ro(x, y)))
        s = sac(g, 90, lambda x, y: ss(1.02, .5, dag(x, y)), .7); cakil(Y, s, .007 + .012 * g.random(len(s)) ** 2, yosun=.2); cevre_(17, .74, 1.16, (.05, .11)); cevre_(9, .1, .7, (.035, .065), .018, (7, 13))
    elif k == 4:          # sık kesme taş, derzi otlu
        patika(Y, taban(.50, 1.16), (rx * 1.35, ry * 1.35), on=.10, iki=1.0, z=.0125); kaplama(Y, (-.72, .72, -.76, .76), lambda x, y: ss(1.0, .80, dag(x, y, .26)), .150, .026, .020, .24, .05, 1.15, pah=.009, yosun=.55, kir=.40, bat=lambda x, y: .8 * ss(.66, 1.0, ro(x, y)))
        cevre_(12, .82, 1.12, (.045, .095)); s = sac(g, 46, lambda x, y: ss(1.05, .6, ro(x, y)), .7); [ot(Y, x, y, int(g.integers(5, 10)), g.uniform(.024, .050), .014) for x, y in s]
    else:          # tam kaldırım: irili ufaklı, ayakla parlamış; kenarında yosun ve küçük çiçek
        patika(Y, taban(.55, 1.10), (rx * 1.3, ry * 1.3), on=.25, iki=lambda x, y: .45 + .55 * ss(.5, .95, ro(x, y)), z=.0095); kaplama(Y, (-.74, .74, -.78, .78), lambda x, y: ss(1.0, .88, dag(x, y, .18)), .132, .007, .017, .17, .14, 1.28, pah=.007, puruz=.002, yosun=lambda x, y: .16 + .50 * ss(.60, .95, ro(x, y)), kir=.10, bombe=.0025, bat=lambda x, y: .75 * ss(.72, 1.0, ro(x, y)))
        cevre_(8, .92, 1.14, (.035, .075), .03); [CV.cicek(Y, math.cos(q) * rx * r, math.sin(q) * ry * r, 6, .055, ((.85, .80, .72), (.80, .52, .04)), (.022, .030)) for q, r in zip(g.random(4) * 6.283, g.uniform(1.0, 1.20, 4))]


# ================================================================ bina zemini
def _avlu(Y, s, R, buyuk):
    """s: 1..5 · R: yapının yarı boyu · buyuk: kale. Ön yüz −Y: orada yol ağzı açık kalır (ot ve çiçek gelmez)"""
    import cevre as CV
    g = Y.r; T = int(g.integers(99)); us = 2.4; ic = R * (.72 if buyuk else .66); kut = lambda x, y: (np.maximum(np.abs(x) - ic, 0) ** us + np.maximum(np.abs(y) - ic, 0) ** us) ** (1 / us) - (R - ic)          # yapının duvarına uzaklık, köşesi yuvarlak
    k_ = 1.35 if buyuk else 1.0; top = np.array([.50, .46, .43, .43, .47])[s - 1] * k_; tas = np.array([.20, .27, .33, .40, .47])[s - 1] * k_; w = (.40 if buyuk else .27) + .035 * s; son = -R - (.98 if buyuk else .64)
    agiz = lambda x, y, e=0.0: ss(w + .12 + e, w - .08 + e, np.abs(x + .05 * np.sin(np.asarray(y) * 4) + .08 * gur(x, y, 4, T + 5))) * ss(son - .10, son + .22, y) * (np.asarray(y) < -R * .5); dag = lambda x, y, a=.17: kut(x, y) + a * k_ * gur(x, y, 2.6, T); L = R + (1.14 if buyuk else .78)
    leke = lambda x, y: np.maximum(np.clip((top + .10 - dag(x, y, .12)) / (.46 * k_), 0, 1) * 1.18, agiz(x, y, .06) * .95); iki = (0, .10, .38, .80, 1.0)[s - 1]; patika(Y, leke, (L, L), on=(lambda x, y: .5 * ss(0, .6, gur(x, y, 3, T))) if s < 3 else .35, iki=iki, n=130 if buyuk else 104, z=.008)
    pay = lambda x, y: ss(tas + .05, tas - .10, dag(x, y)); bat = lambda x, y: .78 * ss(tas - .14, tas + .04, dag(x, y)) * (1 - np.clip(agiz(x, y) * 1.2, 0, 1)) + .55 * np.clip(agiz(x, y) * 1.2, 0, 1) * ss(son + .16, son - .04, y)          # kenar taşı toprağa gömülür
    if s == 1: olas = lambda x, y: (.10 * pay(x, y) + .45 * agiz(x, y, -.06)); P = kaplama(Y, (-L, L, -L, L), olas, .20, .050, .018, .36, .08, yosun=.10, kir=.50, pah=.013)
    elif s == 2: olas = lambda x, y: np.maximum(pay(x, y) * .55 * ss(-.25, .20, gur(x, y, 2.2, T + 3)), .72 * agiz(x, y)); P = kaplama(Y, (-L, L, -L, L), olas, .20, .044, .019, .34, .08, yosun=.18, kir=.45, pah=.013)
    elif s == 3: olas = lambda x, y: np.maximum(pay(x, y) * (.35 + .60 * ss(-.35, .05, gur(x, y, 2.2, T + 3))), .92 * agiz(x, y)); P = kaplama(Y, (-L, L, -L, L), olas, .185, .028, .020, .28, .08, 1.12, yosun=.30, kir=.34, bat=bat)
    elif s == 4: olas = lambda x, y: np.maximum(pay(x, y), agiz(x, y)); P = kaplama(Y, (-L, L, -L, L), olas, .168, .022, .021, .16, .05, 1.20, yosun=lambda x, y: .30 + .40 * ss(tas - .2, tas, kut(x, y)), kir=.34, bat=bat)
    else: olas = lambda x, y: np.maximum(pay(x, y), agiz(x, y)); P = kaplama(Y, (-L, L, -L, L), olas, .185, .009, .020, .10, .10, 1.25, pah=.008, puruz=.002, yosun=lambda x, y: .12 + .60 * ss(tas - .20, tas, kut(x, y)), kir=.10, bombe=.004, bat=bat)
    if s < 4: p = sac(g, (150, 420, 260)[s - 1] * (2 if buyuk else 1), lambda x, y: ss(top * .9, top * .3, dag(x, y)), L); cakil(Y, p, .007 + .015 * g.random(len(p)) ** 2, yosun=.1 * s)
    for _ in range((9, 11, 9, 6, 4)[s - 1] * (2 if buyuk else 1)):          # kenara saçılmış kaya
        a, q = g.random() * 6.283, g.uniform(.10, top + .06); x, y = math.cos(a) * (R + q), math.sin(a) * (R + q)
        if not agiz(x, y, .1): kaya(Y, x, y, g.uniform(.018, .045 if not buyuk else .065))
    kenar = max(top - .06, tas + .02); acik = lambda x, y: 1 - np.clip(agiz(x, y, .12) * 3, 0, 1); ot_ser(Y, lambda x, y: np.exp(-((dag(x, y, .12) - kenar - .02) / .12) ** 2) * .7 * acik(x, y), int((130, 175, 215, 250, 270)[s - 1] * (1.8 if buyuk else 1)), L, (.055, .105 + .008 * s))
    if s >= 3: p = sac(g, (24, 70, 26)[s - 3] * (2 if buyuk else 1), lambda x, y: (kut(x, y) < tas) * 1.0, L); [ot(Y, x, y, int(g.integers(5, 10)), g.uniform(.022, .050), .014) for x, y in p]          # derzde biten ot
    cic = (0, 0, 5, 13, 26)[s - 1] * (1.7 if buyuk else 1); p = sac(g, int(cic), lambda x, y: np.exp(-((kut(x, y) - kenar - .02) / .07) ** 2) * acik(x, y), L); [CV.cicek(Y, x, y, int(g.integers(7, 13)), g.uniform(.06, .11), z=(.040, .065)) for x, y in p]
    if s == 5: [CV.yaprakli(Y, x, y, r, r * 1.05, int(2600 * r)) for x, y, r in ((-R - .22, R + .10, .10), (R + .16, R + .16, .12), (R + .24, R * .35, .08), (-R - .20, R * .62, .075))]


YAPI = {**{f'kamp_yer_{i}': (lambda Y, i=i: _avlu(Y, i, .84, False)) for i in range(1, 6)}, **{f'tower_{i}': (lambda Y, i=i: _avlu(Y, i, 1.36, True)) for i in range(1, 6)}}


def kur(ad, kol, takim='mavi', don=0.0, tohum=5, **_):
    """ad: kamp_yer_<1..5> ya da tower_<1..5> (kalenin yalnız zemini)"""
    Y = Q.Yapi(ad + '_yer', tohum + sum(map(ord, ad))); Y.don = don; Y.kay = np.zeros(3); Y.ates = []; YAPI[ad](Y); Y.tepe, Y.govde = 1.2, 1.0; Y.nesne = Y.bitir(kol); return Y
