"""Yerleşimin çevre parçaları: binaların arasını dolduran eşya öbekleri ve ezilmiş toprak yamaları.
Her parça kendi başına bir resim (kuşbakışı) ve bir ağdır (komutan gözü); nereye konacağını istemci seçer (client/js/cevre.js)."""
import math
import numpy as np
import orgu as Q
import kale as K
import sarmasik as S
import yer as Z
from orgu import blok, eksen, direk, kiris, boru, fici, sandik, odun, kaya, ot, ot_ser, cit, toprak, doseme, kalaslar, civi, _donel, _bez


def cuval(Y, x, y, z=0.0, r=.085, h=.15, yatik=None, renk=(.46, .36, .22)):
    """Ağzı bağlı çuval"""
    n, m = 26, 12; t = np.linspace(0, 2 * math.pi, n + 1)[:-1]; q = np.linspace(0, 1, m + 1); R = r * np.array([.80, .97, 1.04, 1.06, 1.05, 1.0, .93, .82, .64, .40, .20, .17, .26]); Z = h * np.array([0, .03, .12, .24, .38, .52, .64, .75, .84, .92, .98, 1.05, 1.14]); T, Rr = np.meshgrid(t, R); fz = np.repeat(Z, n); kr = 1 + .05 * np.sin(T.ravel() * 7 + fz * 30 + x * 40) * (fz / h) ** 1.5 + .04 * Q.gurultu(np.cos(T.ravel()) * 3 + x * 9, np.sin(T.ravel()) * 3, fz * 12, 1.0, 5, 3); P = np.stack([np.cos(T.ravel()) * Rr.ravel() * kr, np.sin(T.ravel()) * Rr.ravel() * kr * .86, fz], 1)
    if yatik is not None: a = math.radians(yatik); P = np.stack([P[:, 2] - h * .5, P[:, 1], P[:, 0] + r * .82], 1); P = np.stack([P[:, 0] * math.cos(a) - P[:, 1] * math.sin(a), P[:, 0] * math.sin(a) + P[:, 1] * math.cos(a), P[:, 2]], 1)
    i, j = np.meshgrid(np.arange(m), np.arange(n), indexing='ij'); k = (j + 1) % n; F = np.stack([i * n + j, i * n + k, (i + 1) * n + k, (i + 1) * n + j], -1).reshape(-1, 4); _bez(Y, P + [x, y, z], np.stack([T.ravel() * r, fz], 1), np.tile(np.array(renk) * (.85 + .3 * Y.r.random()), (len(P), 1)), F)


def yaprakli(Y, x, y, r=.17, h=.20, n=420, mat='yaprak', z=0.0):
    """Çalı: küre kabuğuna dizili küçük yapraklar"""
    g = Y.r; d = g.normal(size=(n, 3)); d /= np.linalg.norm(d, axis=1, keepdims=True); d[:, 2] = np.abs(d[:, 2]) * 1.05 - .12; ob = 1 + .28 * Q.gurultu(d[:, 0] * 2 + x * 7, d[:, 1] * 2 + y * 7, d[:, 2] * 2, 1.0, 3, 3); q = (.72 + .32 * g.random(n)) * ob; C = np.stack([x + d[:, 0] * r * q, y + d[:, 1] * r * q, z + np.maximum(.012, d[:, 2] * h * q + .02)], 1)
    a = np.cross(d, g.normal(size=(n, 3))); a /= np.maximum(np.linalg.norm(a, axis=1, keepdims=True), 1e-6); b = np.cross(d, a) * .55 + d * .5; e = (.020 + .016 * g.random(n))[:, None]; V = np.stack([C - a * e * .5, C + b * e * .2 + a * e * .1 - d * .002, C + b * e * 1.1, C + a * e * .5 + b * e * .1], 1); Y.ekle(mat, V.reshape(-1, 3), np.arange(n * 4).reshape(-1, 4), V.reshape(-1, 3), np.repeat(g.random(n), 4), np.repeat(g.random(n), 4), np.repeat(np.clip(d[:, 2] + .35, 0, 1), 4), dus=False)
    if Y.D is not None: q = V[::4]; o = q.mean(1, keepdims=True); Y.dus(mat, (o + (q - o) * [2.1]).reshape(-1, 3), np.arange(len(q) * 4).reshape(-1, 4), 'yaprak')


def saman(Y, x, y, rx=.20, ry=.17, h=.17, n=1500, z=0.0):
    """Saman öbeği: sarı sap yığını"""
    g = Y.r; V, F = _donel(np.array([1.0, .96, .84, .62, .34, .02]), np.array([0, .25, .52, .78, .95, 1.0]), 24, (0, 0)); V = V * [rx * .92, ry * .92, h * .92]; Y.ekle('saman', V + [x, y, z], F, V, .3, .3, .5)
    a, u = g.random(n) * 6.283, g.random(n) ** .8; q = np.sqrt(np.clip(1 - u ** 1.6, 0, 1)); C = np.stack([x + np.cos(a) * rx * q, y + np.sin(a) * ry * q, z + u * h], 1); b = a + g.normal(size=n) * .9; e = g.normal(size=n) * .35; d = np.stack([np.cos(b), np.sin(b), e - .35 * q], 1); d /= np.linalg.norm(d, axis=1, keepdims=True); s = np.stack([-d[:, 1], d[:, 0], 0 * b], 1); L = .035 + .045 * g.random(n); w = .0022; V = np.stack([C - d * L[:, None] * .5 - s * w, C - d * L[:, None] * .5 + s * w, C + d * L[:, None] * .5 + s * w, C + d * L[:, None] * .5 - s * w], 1); V[..., 2] = np.maximum(V[..., 2], z + .003); Y.ekle('saman', V.reshape(-1, 3), np.arange(n * 4).reshape(-1, 4), V.reshape(-1, 3), np.repeat(g.random(n), 4), np.repeat(g.random(n), 4), np.repeat(g.random(n), 4), dus=False)


def balya(Y, x, y, z=0.0, a=.24, b=.13, h=.12, don=0.0):
    """İpli saman balyası"""
    q = math.radians(don); f = eksen((x, y, z), (math.cos(q), math.sin(q), 0), (-math.sin(q), math.cos(q), 0), (0, 0, 1)); blok(Y, 'saman', [(0, 0, h / 2)], [(a / 2, b / 2, h / 2)], f, .018, (7, 4, 4), arka=True, puruz=.006, frek=26, oyna=.4)
    for u in (-a * .24, a * .24): boru(Y, 'halat', [f(np.array(u), np.array(w), np.array(v)) for w, v in ((-b / 2 - .004, .0), (-b / 2 - .004, h + .004), (b / 2 + .004, h + .004), (b / 2 + .004, 0))], .0035, 5)
    g = Y.r; n = 180; p = np.stack([(g.random(n) - .5) * a * 1.05, (g.random(n) - .5) * b * 1.15, h * g.random(n) * 1.04], 1); C = np.stack([f(np.array(i[0]), np.array(i[1]), np.array(i[2])) for i in p]); b_ = g.random(n) * 6.28; d = np.stack([np.cos(b_), np.sin(b_), g.normal(size=n) * .5], 1) * .016; s = np.stack([-d[:, 1], d[:, 0], 0 * b_], 1) * .10; V = np.stack([C - d - s, C - d + s, C + d + s, C + d - s], 1); Y.ekle('saman', V.reshape(-1, 3), np.arange(n * 4).reshape(-1, 4), V.reshape(-1, 3), np.repeat(g.random(n), 4), np.repeat(g.random(n), 4), .7)


def cicek(Y, x, y, n=9, R=.12, renk=((.85, .80, .72), (.80, .52, .04), (.42, .10, .42)), z=(.07, .06)):
    g = Y.r; c = renk[int(g.integers(len(renk)))]
    for _ in range(n):
        a, q = g.random() * 6.28, R * g.random() ** .5; p = np.array([x + math.cos(a) * q, y + math.sin(a) * q, z[0] + z[1] * g.random()]); direk(Y, p * [1, 1, 0], p, .0014, .0012, 2, 4); m = 6; t = np.arange(m) / m * 6.283 + g.random(); r = .010 + .005 * g.random(); V = np.vstack([p + [0, 0, .003], p + np.stack([np.cos(t) * r, np.sin(t) * r, 0 * t + .004 * g.random()], 1)]); i = np.arange(m); _bez(Y, V, V[:, :2], np.tile(np.array(c), (len(V), 1)), np.stack([0 * i, 1 + i, 1 + (i + 1) % m, 1 + (i + 1) % m], 1)[:, :4])


# ---------------------------------------------------------------- eşya öbekleri (hepsi ±.42 m içinde, ortası 0,0)
def p_fici(Y): fici(Y, -.13, .04); fici(Y, .08, .13, .088, .23); fici(Y, .06, -.12, .080, .21, yatik=24); sandik(Y, -.12, -.21, .17, .13, .12, 14); ot(Y, .22, .02, 18, .10, .04); ot(Y, -.26, -.05, 16, .09, .04)
def p_sandik(Y): sandik(Y, -.06, .08, .24, .18, .16, 6); sandik(Y, -.05, .08, .16, .13, .11, -16, .175); sandik(Y, .20, .02, .18, .14, .13, -10); cuval(Y, -.22, -.12); cuval(Y, -.05, -.15, yatik=20); cuval(Y, .12, -.20, r=.075, h=.13); ot(Y, .30, -.12, 16, .09, .04)
def p_odun(Y): odun(Y, -.05, .13, 4, 6, .36, .030); direk(Y, (.17, -.15, -.02), (.17, -.15, .15), .072, .070, 1, 14); direk(Y, (.17, -.13, .13), (.30, -.24, .27), .009, .008, 2, 7); blok(Y, 'demir', [(0, 0, 0)], [(.034, .006, .020)], eksen((.185, -.145, .155), (.6, .5, .3), (.5, -.8, .1), (0, .1, 1)), .003, (1, 1, 1), arka=True, puruz=0, oyna=0); [direk(Y, (x, y, .022), (x + .13 * math.cos(a), y + .13 * math.sin(a), .024), .024, .022, i % 3, 9) for i, (x, y, a) in enumerate(((-.18, -.14, .5), (-.05, -.20, -.4), (.02, -.09, 1.2)))]; ot(Y, -.30, .06, 18, .10, .05)
def p_saman(Y): saman(Y, .05, .10, .25, .21, .23); balya(Y, -.20, -.12, don=18); balya(Y, -.19, -.11, .125, .22, .12, .11, 4); direk(Y, (.24, -.12, 0), (.11, .02, .44), .008, .007, 2, 7); [direk(Y, (.24 + d, -.12, .10), (.262 + d * 1.3, -.145, .0), .0035, .003, 0, 5) for d in (-.03, 0, .03)]
def p_araba(Y):
    """İki tekerlekli yük arabası, saman ve çuval yüklü"""
    z = .19; kalaslar(Y, eksen((-.26, -.16, z), (1, 0, 0), (0, 0, 1), (0, 1, 0)), 0, .52, 0, .32, 0, .075, .018)
    for y in (-.16, .16): kiris(Y, (-.30, y, z - .02), (.62, y * .72, z - .055), .032, .036, tur=1); kalaslar(Y, eksen((-.26, y, z), (1, 0, 0), (0, math.copysign(1, y), 0), (0, 0, 1)), 0, .52, .01, .13, 0, .10, .014); [direk(Y, (x, y, z), (x, y * 1.10, z + .17), .011, .010, 1, 7) for x in (-.24, 0, .24)]
    f = lambda sx: [K._teker(Y, np.array([sx, 0, .165]), .165)]
    for y in (-.205, .205):
        c = np.array([-.02, y, .165]); t = np.linspace(0, 2 * math.pi, 33); R = .165; boru(Y, 'ahsap0', np.stack([c[0] + R * np.cos(t), 0 * t + y, c[2] + R * np.sin(t)], 1), .016, 8); boru(Y, 'demir', np.stack([c[0] + (R + .013) * np.cos(t), 0 * t + y, c[2] + (R + .013) * np.sin(t)], 1), .007, 6); [direk(Y, c, c + [math.cos(a) * R, 0, math.sin(a) * R], .010, .008, 1, 6) for a in np.arange(8) * math.pi / 4 + .2]; direk(Y, c - [0, .03, 0], c + [0, .03, 0], .030, .030, 1, 10)
    direk(Y, (.44, 0, .0), (.42, 0, z - .03), .013, .012, 1, 7); saman(Y, -.10, .02, .15, .12, .12, 700, z + .01); cuval(Y, .12, -.04, z + .015, .075, .14); cuval(Y, .15, .08, z + .015, .07, .13)
def p_citx(Y): cit(Y, (-.44, 0), (.44, .0), .30); ot(Y, -.3, .03, 18, .12, .05); ot(Y, .15, -.03, 20, .11, .05); ot(Y, .38, .03, 14, .10, .04)
def p_city(Y): cit(Y, (0, -.44), (0, .44), .30); ot(Y, .03, -.3, 18, .12, .05); ot(Y, -.03, .15, 20, .11, .05); ot(Y, .03, .38, 14, .10, .04)
def p_cali(Y): yaprakli(Y, -.08, .05, .17, .21, 700); yaprakli(Y, .14, -.03, .12, .15, 420); kaya(Y, .02, -.15, .06); [ot(Y, x, y, 18, .11, .05) for x, y in ((-.22, -.08), (.24, .10), (.10, -.18))]; cicek(Y, -.12, -.18)
def p_cicek(Y): [ot(Y, x, y, 20, .10, .05) for x, y in ((-.12, .06), (.08, .10), (.02, -.09), (.17, -.06))]; cicek(Y, -.03, .02, 14, .15); cicek(Y, .12, -.10, 9, .09)
def p_kaya(Y): kaya(Y, -.06, .04, .15); kaya(Y, .12, -.02, .10); kaya(Y, -.02, -.14, .07); kaya(Y, .20, .10, .05); [ot(Y, x, y, 18, .11, .04) for x, y in ((-.20, -.05), (.10, .13), (.06, -.13))]
def p_kutuk(Y): direk(Y, (-.10, .06, -.03), (-.10, .06, .13), .095, .080, 1, 16); direk(Y, (.02, -.14, .045), (.36, -.02, .045), .045, .038, 0, 12); direk(Y, (-.02, -.05, .036), (.26, .12, .036), .036, .030, 1, 11); ot(Y, -.22, .0, 20, .12, .04); ot(Y, .16, .16, 16, .10, .04); yaprakli(Y, .28, .16, .08, .09, 200)
def p_silah(Y): K._mizraklik(Y, 0, .08, 0); K.kalkancik(Y, eksen((0, -.02, 0), (1, 0, 0), (0, -.96, .28), (0, .28, .96)), -.20, .11, .105, .0); K.kalkancik(Y, eksen((0, -.05, 0), (1, 0, 0), (0, -.96, .28), (0, .28, .96)), .06, .11, .105, .0); sandik(Y, .27, -.08, .16, .12, .10, 10)
def p_cuval(Y): [cuval(Y, *a, **b) for a, b in (((-.12, .06), {}), ((.05, .10), dict(r=.09, h=.16)), ((-.02, -.07), dict(yatik=12)), ((.20, .0), dict(r=.075, h=.13)), ((.01, .02, .125), dict(yatik=70, r=.075, h=.14)))]; fici(Y, -.27, -.06, .07, .18); ot(Y, .28, -.10, 14, .09, .03)
def p_ates(Y):
    """Kamp ateşi: taş halka, közler, üç ayaklı kazan"""
    for a in np.arange(9) * 6.283 / 9: kaya(Y, math.cos(a) * .15, math.sin(a) * .15, .042)
    for a in (.3, 1.4, 2.6, 3.9, 5.2): direk(Y, (math.cos(a) * .12, math.sin(a) * .12, .012), (-math.cos(a) * .02, -math.sin(a) * .02, .075), .017, .014, 1, 8)
    V, F = _donel(np.array([.11, .09, .05, .003]), np.array([.004, .018, .030, .034]), 18, (0, 0)); Y.ekle('kor', V, F, V)
    for a in (.5, 2.6, 4.7): direk(Y, (math.cos(a) * .21, math.sin(a) * .21, 0), (0, 0, .42), .010, .008, 1, 7)
    V, F = _donel(np.array([.004, .050, .074, .078, .066, .070, .062, .004]), np.array([.150, .155, .185, .22, .255, .262, .250, .235]), 20, (0, 0)); Y.ekle('demir', V, F, V); boru(Y, 'demir', [(0, 0, .40), (0, 0, .29)], .003, 5); Y.ates = [np.array([0, 0, .06, .16])]; direk(Y, (-.30, -.20, .035), (.02, -.31, .035), .038, .036, 0, 11)
def p_tas(Y):
    """Kesme taş yığını, kalemler: sur ustasının bıraktığı"""
    f = eksen((0, 0, 0), (1, 0, 0), (0, 1, 0), (0, 0, 1)); blok(Y, 'tas', [(-.14, .06, .055), (.05, .08, .055), (.21, .03, .055), (-.05, .06, .160), (.12, .06, .160), (.03, .07, .262)], [(.090, .062, .052)] * 6, f, .010, (3, 2, 2), arka=True, puruz=.005, oyna=1.2); blok(Y, 'tas2', [(-.20, -.15, .045), (.04, -.17, .035)], [(.075, .055, .045), (.055, .050, .035)], f, .010, (3, 2, 2), arka=True, puruz=.005, oyna=2.0); [kaya(Y, Y.r.uniform(-.34, .34), Y.r.uniform(-.30, -.05), Y.r.uniform(.015, .035)) for _ in range(9)]; direk(Y, (.16, -.20, .012), (.33, -.12, .012), .007, .007, 2, 6); ot(Y, .32, .12, 14, .08, .03)
def p_kereste(Y):
    """İstiflenmiş kalas ve kazıklar"""
    for k in range(3):
        for i in range(5 - k): kiris(Y, (-.32 + Y.r.random() * .04, (i - (4 - k) / 2) * .066 + .06, .02 + k * .034), (.30 + Y.r.random() * .06, (i - (4 - k) / 2) * .066 + .06, .02 + k * .034), .058, .028)
    [direk(Y, (-.30, -.14 - i * .062, .028), (.26, -.13 - i * .060, .028), .027, .025, i % 3, 10, sivri=.08) for i in range(3)]; ot(Y, .36, .0, 14, .09, .03)
def p_ok(Y):
    """Okçu hedefi: üç ayaklı saman tahta, saplanmış oklar"""
    for x in (-.13, .13): direk(Y, (x * 1.3, -.02, -.03), (x, .04, .50), .013, .011, 1, 7)
    direk(Y, (0, .24, -.02), (0, .05, .48), .013, .011, 1, 7); f = eksen((0, .02, .31), (1, 0, 0), (0, -.97, .24), (0, .24, .97)); n = 32; t = np.linspace(0, 6.2832, n + 1)[:-1]; rr = np.array([0, .035, .036, .075, .076, .115, .116, .155, .165]); re = [(.55, .06, .04), (.55, .06, .04), (.62, .56, .44), (.62, .56, .44), (.05, .12, .42), (.05, .12, .42), (.62, .56, .44), (.62, .56, .44), (.30, .22, .11)]; U = (rr[:, None] * np.cos(t)).ravel(); W = (rr[:, None] * np.sin(t)).ravel(); i, j = np.meshgrid(np.arange(8), np.arange(n), indexing='ij'); k = (j + 1) % n; _bez(Y, f(U, 0 * U + .035, W), np.stack([U, W], 1), np.repeat(np.array(re), n, 0), np.stack([i * n + j, i * n + k, (i + 1) * n + k, (i + 1) * n + j], -1).reshape(-1, 4)); V, F = _donel(np.array([.165, .170, .160]), np.array([-.03, 0, .034]), n, (0, 0)); Y.ekle('saman', f(V[:, 0], V[:, 2], V[:, 1]), F, V)
    for u, v in ((.03, .02), (-.05, .06), (.07, -.05)): p = f(np.array(u), np.array(.02), np.array(v)); q = f(np.array(u + .02), np.array(.20), np.array(v + .03)); direk(Y, p, q, .0035, .0035, 2, 5)
    K._okluk(Y, .26, -.14, 0.0, 9); ot(Y, -.24, .08, 16, .10, .04)
def p_kuyu(Y):
    """Taş bilezikli küçük kuyu"""
    f = Q.yuvarlak((0, 0), .17); Q.or_(Y, f, f.L, 0, .20, 'tas', sira=(.05, .07), en=(.07, .12)); Q.sira_blok(Y, f, f.L, .20, .03, .015, .05, en=(.09, .14)); V, F = _donel(np.array([.13, .13]), np.array([.02, .20]), 20, (0, 0)); Y.ekle('moloz', V, F[:, ::-1], V); V, F = _donel(np.array([.135, .001]), np.array([.05, .05]), 20, (0, 0)); Y.ekle('demir', V, F, V)
    for x in (-.19, .19): direk(Y, (x, 0, 0), (x, 0, .50), .016, .014, 1, 8)
    direk(Y, (-.21, 0, .42), (.21, 0, .42), .018, .018, 0, 9); Q.besik(Y, 0, 0, .20, .13, .49, .13, 'x', sacak=.04, adim=.05); boru(Y, 'halat', [(0, 0, .42), (0, 0, .27)], .004, 5); fici(Y, .27, -.10, .055, .12)

def p_sarmasik(Y):
    """Yıkık duvar parçası: basamak basamak dökülmüş kesme taş, sarmaşık bağlamış"""
    g = Y.r; f = eksen((0, 0, 0), (1, 0, 0), (0, 1, 0), (0, 0, 1)); C, H = [], []
    for k, (a, b) in enumerate(((-.37, .37), (-.33, .36), (-.18, .36), (-.02, .33), (.10, .30))):          # sıra: soldan sağa yükselir
        h = .105; x = a
        while x < b - .05: e = min(b - x, g.uniform(.13, .22)); e = b - x if b - x - e < .07 else e; C.append((x + e / 2, g.normal() * .004, k * h + h / 2 - .03)); H.append((e / 2 - .003, .088 + g.normal() * .004, h / 2 - .002)); x += e
    blok(Y, 'tas', C, H, f, .012, (4, 3, 2), arka=True, puruz=.006, oyna=1.0); [kaya(Y, x, y, s) for x, y, s in ((-.34, .19, .07), (-.20, .25, .045), (-.40, .03, .04), (.06, .24, .035), (.38, .16, .035))]
    S.sarmasik(Y, [(.20, .092), (.37, .02, .02, .7)], kaplama=.42, yas=.75, cicek=.30, ucgen=1100, kokler=False, izin=lambda P, N: P[:, 2] < .50); S.kok(Y, .20, .10, 90, boy=.17, r=.014, n=4); [ot(Y, x, y, 18, .10, .04) for x, y in ((.05, .15), (-.26, .13), (.42, -.04), (-.10, .17))]
def p_asma(Y):
    """Küçük asma çardağı: dört direk, üstünde ızgara, gölgesinde oturak"""
    for x in (-.32, .32):
        for y in (-.21, .21): direk(Y, (x, y, -.05), (x, y, .66), .021, .018, 1, 9)
    for y in (-.21, .21): kiris(Y, (-.41, y, .675), (.41, y, .675), .032, .036, tur=1)
    for x in (-.30, -.10, .10, .30): kiris(Y, (x, -.31, .705), (x, .31, .705), .022, .024, tur=2)
    S.asma(Y, [(.33, .24, 0), (.33, .235, .64), (.24, .21, .73), (-.12, .15, .735), (-.36, .02, .73)], salkim=7, yaprak=150); S.asma(Y, [(-.33, .24, 0), (-.33, .235, .62), (-.24, .12, .735), (.10, -.10, .735), (.34, -.20, .73)], salkim=4, yaprak=130); S.kok(Y, .33, .24, 90, boy=.15, r=.012)
    blok(Y, 'tas2', [(0, 0, .055)], [(.17, .075, .055)], eksen((0, 0, 0), (1, 0, 0), (0, 1, 0), (0, 0, 1)), .012, (4, 2, 2), arka=True, puruz=.005); [ot(Y, x, y, 16, .09, .04) for x, y in ((.26, .30), (-.38, .20), (.38, -.18))]
def p_fidan(Y):
    """Meyve fidanı: 1,4 m, kazığa bağlı, dibi çapalı"""
    g = Y.r; Z.patika(Y, lambda x, y: np.clip(1.5 - np.hypot(x, y) / .16, 0, 1), (.30, .30), on=.6, n=24); govde = [(.0, .0, -.05), (.012, -.006, .30), (-.012, .012, .62), (.004, .004, .86)]
    boru(Y, 'ahsap1', govde, [.031, .026, .021, .015], 10)
    UC = [(.17, .06, 1.02, .19), (-.16, .10, 1.00, .18), (.02, -.17, 1.04, .18), (.0, .03, 1.18, .20), (.06, .17, .92, .14)]
    for x, y, z, r in UC: direk(Y, (.0, .0, .60 + .2 * g.random()), (x * .85, y * .85, z), .013, .006, 1, 7); yaprakli(Y, x, y, r, r * 1.05, int(3000 * r), z=z - .05); yaprakli(Y, x, y, r * .72, r * .5, int(900 * r), z=z - .10)
    for x, y, z, r in UC:
        for _ in range(3): d = g.normal(size=3); d[2] = abs(d[2]) * .7 - .1; d[:2] = np.abs(d[:2]) * [1, 1] if g.random() < .7 else d[:2]; d /= np.linalg.norm(d); c = np.array([x, y, z]) + d * r * [1.0, 1.0, .9]; V, F = _donel(np.array([.002, .011, .016, .013, .004]), np.array([-.015, -.010, .0, .010, .014]) + c[2], 8, c[:2]); _bez(Y, V, V[:, :2], np.tile(np.array([(.50, .045, .020), (.58, .20, .030)][int(g.integers(2))]), (len(V), 1)), F)
    direk(Y, (.085, -.05, -.05), (.075, -.045, .62), .011, .010, 2, 7, sivri=.02); boru(Y, 'halat', [(.082, -.05, .50), (.0, .022, .505), (-.030, .0, .50), (.082, -.05, .495)], .004, 5); [ot(Y, x, y, 16, .10, .04) for x, y in ((.20, .10), (-.18, .12), (.05, -.20))]
def p_gul(Y):
    """Gül öbeği: iki çalı, dibinde taş"""
    S.gul(Y, -.10, .05, r=.17, h=.32, renk='pembe'); S.gul(Y, .17, .10, r=.13, h=.25, n=7, renk='kirmizi', yaprak=260); S.gul(Y, .08, -.17, r=.12, h=.22, n=6, renk='krem', yaprak=230); [kaya(Y, x, y, s) for x, y, s in ((.02, .20, .045), (.27, -.05, .04), (-.24, .16, .035))]; [ot(Y, x, y, 16, .09, .04) for x, y in ((-.27, -.03), (.26, .20), (-.05, -.24))]


# ---------------------------------------------------------------- zemin yamaları: üst üste gelince kesintisiz toprak olur
def _yama(Y, rx, ry, cakil=14, otlar=16, us=2.0, tas=0.0):
    g = Y.r; toprak(Y, 0, 0, rx * 1.12, ry * 1.12, us, n=60)
    if tas: doseme(Y, -rx, rx, -ry, ry, lambda x, y: tas * np.clip(1.25 - 1.5 * np.hypot(x / rx, y / ry), 0, 1), 'tas', (.09, .17), .018)
    for _ in range(cakil): a, q = g.random() * 6.283, g.random() ** .5 * .95; kaya(Y, math.cos(a) * q * rx, math.sin(a) * q * ry, g.uniform(.010, .030))
    for _ in range(otlar): a, q = g.random() * 6.283, g.uniform(.72, 1.18); ot(Y, math.cos(a) * q * rx, math.sin(a) * q * ry, int(g.integers(10, 22)), g.uniform(.05, .11), .035)
def y_a(Y): _yama(Y, .62, .62)
def y_b(Y): _yama(Y, .70, .56, 18, 14)
def y_c(Y): _yama(Y, .55, .68, 10, 18)
def y_d(Y): _yama(Y, .85, .85, 22, 20)
def y_tas(Y): _yama(Y, .72, .72, 8, 14, tas=1.0)
def y_tas2(Y): _yama(Y, .60, .75, 10, 14, tas=.8)
def y_ot(Y): _g = Y.r; [ot(Y, _g.normal() * .26, _g.normal() * .26, int(_g.integers(12, 24)), _g.uniform(.06, .14), .05) for _ in range(20)]; cicek(Y, .05, .02, 10, .26)
def y_ot2(Y): _g = Y.r; [ot(Y, _g.normal() * .30, _g.normal() * .20, int(_g.integers(12, 24)), _g.uniform(.05, .12), .05) for _ in range(16)]; [kaya(Y, _g.normal() * .22, _g.normal() * .2, _g.uniform(.015, .04)) for _ in range(6)]


PARCA = {k: v for k, v in globals().items() if k.startswith(('p_', 'y_')) and callable(v)}
PARCA.update({f'y_y{k}{c}': (lambda Y, k=k, c=c: Z.yol(Y, k, c)) for k in range(1, 6) for c in 'abc'})          # yolun beş kademesi, üçer çeşit (yer.py)


def kur(ad, kol, takim='mavi', don=0.0, tohum=11):
    Y = Q.Yapi(ad, tohum + sum(map(ord, ad)), np.array(K.BEZ[takim])); Y.don = don; Y.kay = np.zeros(3); Y.cati = f'cati_{takim}'; PARCA[ad](Y); Y.nesne = Y.bitir(kol); return Y
