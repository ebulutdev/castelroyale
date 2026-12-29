# Kule İttifakı — kale (beş seviye), savunma kuleleri, surlar ve oturdukları yerin çevresi.
#
#   import kale; Y = kale.kur('tower_5', kol, takim='mavi', hasar=0)       ad: tower_1..5 · def_archer|fire|double|catapult · wall_stone_* · wall_wood_*
# Ön yüz −Y'dir. Ölçüler oyun metresi (asker 1,0 m; hücre 1,0 m). Zemindeki taban ±1,36 m'yi geçmez: çarpışma ve yerleşim aynı kalır.
import math
import numpy as np
import orgu as Q
import sarmasik as S
from orgu import Yapi, Delik, duz, yuvarlak, talus, dunya, or_, kose, pencere, kemer, kapi, mazgal, konsol, sira_blok, kulah, besik, kirma, kiris, kalaslar, direk, boru, flama, sancak, moloz, mesale, civi, blok, eksen, sirt, _donel, toprak, doseme, fici, sandik, odun, kaya, ot, ot_ser, cit, kazik

TAKIM = {'kirmizi': (.235, .018, .014), 'mavi': (.020, .055, .175), 'yesil': (.030, .095, .035), 'sari': (.36, .21, .030)}
T = 1.36              # taban yarı eni


def yuzler(cx, cy, hx, hy, sev=None, dis=0.0):
    """Dikdörtgen kulenin dört yüzü: ön, sağ, arka, sol"""
    return [duz((cx - hx, cy - hy), (1, 0), 2 * hx, sev, dis), duz((cx + hx, cy - hy), (0, 1), 2 * hy, sev, dis), duz((cx + hx, cy + hy), (-1, 0), 2 * hx, sev, dis), duz((cx - hx, cy + hy), (0, -1), 2 * hy, sev, dis)]


def kare(Y, cx, cy, hx, hy, z0, z1, delik=((), (), (), ()), sev=None, akis=(), mat='tas', kose_=True, atla=(), **k):
    F = yuzler(cx, cy, hx, hy, sev)
    for i, f in enumerate(F):
        if i in atla: continue
        or_(Y, f, f.L, z0, z1, mat, delik=delik[i], akis=akis, **k)
        for d in delik[i]:
            if d.isik is not None: pencere(Y, f, d)
    if kose_:
        for sx, sy in ((-1, -1), (1, -1), (1, 1), (-1, 1)): kose(Y, cx + sx * hx, cy + sy * hy, sx, sy, z0, z1, sev)
    return F


def burc(Y, x, y, R, z0, z1, disa, sev=None, pen=(), akis=(), mat='tas', **k):
    """Yuvarlak burç gövdesi. pen: [(açı, v0, v1, g)]; disa: burcun dışa baktığı açı (derece)"""
    f = yuvarlak((x, y), R, sev); D = [Delik(math.radians((a + disa) % 360) * R, p, q, g, cerceve=.04) for a, p, q, g in pen]; or_(Y, f, f.L, z0, z1, mat, delik=D, halka=True, akis=akis, en=(.085, .19), **k)
    for d in D: pencere(Y, f, d, derin=.10)
    return f


def burc_ust(Y, x, y, R, z, h, disa, sacak=.12, H=1.2, takim=True, faz=0.0, pen=4, uc=True):
    """Burcun taşan üst katı: konsol, geniş pencereler (ahşap kepenkli), külah, flama"""
    f0 = yuvarlak((x, y), R); konsol(Y, f0, f0.L, z, .055, .105, .10, .024, halka=True); R2 = R + .055; f = yuvarlak((x, y), R2); sira_blok(Y, f, f.L, z, .045, .012, .09, en=(.12, .2))
    A = [disa + (i - (pen - 1) / 2) * 62 for i in range(pen)]; D = [Delik(math.radians(a % 360) * R2, z + .20, z + .36, .062, kemer=False, cerceve=.03) for a in A]; or_(Y, f, f.L, z + .045, z + h, delik=D, halka=True, en=(.08, .17), sira=(.062, .1), akis=[(z + h, .3, .5)])
    for a, d in zip(A, D):
        pencere(Y, f, d, derin=.09, parmak=False)
        P = lambda s, w, v: f(np.array(d.u + s), np.array(w), np.array(v)); kiris(Y, (P(0, .012, d.v1 + .02) + P(0, .055, d.v1 - .015)) / 2 + (P(-.07, .035, d.v1) - P(0, .035, d.v1)), (P(0, .012, d.v1 + .02) + P(0, .055, d.v1 - .015)) / 2 + (P(.07, .035, d.v1) - P(0, .035, d.v1)), .010, .085, ust=P(0, .10, d.v1 - .10) - P(0, 0, d.v1 + .02), tur=0)
    sira_blok(Y, f, f.L, z + h, .035, .020, .09, en=(.12, .2)); return kulah(Y, (x, y), z + h + .035, R2 + .02, H, sacak, bayrak=dict(faz=faz, boy=.40, en=.15, direk_boy=.42, yon=(1, -.25)) if takim else None)


def sur_duvar(Y, p, q, z, kal=.20, delik=(), diz=True, akis=None):
    """İki burç arası sur: dış yüz mazgallı, içte ahşap yürüyüş yolu. p → q: dış yüz p'den q'ya giderken sağdadır"""
    p, q = np.array(p, float), np.array(q, float); L = float(np.linalg.norm(q - p)); ex = (q - p) / L; f = duz(p, ex, L, talus(.06, .42)); g = duz(p, ex, L); or_(Y, f, L, -.12, z, delik=delik, akis=akis or [(z, .75, .75)])
    n = np.array([ex[1], -ex[0]]); b = duz(q - n * kal, -ex, L); or_(Y, b, L, -.05, z + .08, 'moloz', delik=()); konsol(Y, g, L, z + .005, .050, .115, .10, .022); sira_blok(Y, g, L, z, .045, .062, .16); ust = mazgal(Y, g, L, z + .045, .17, .150, .100, .052, .095, .085)
    a = duz(p - n * .045, ex, L); kalaslar(Y, eksen((*(p - n * .05), z + .06), (*ex, 0), (0, 0, 1), (*(-n), 0)), 0, L, 0, kal + .02, 0, .075, .018, dik=True); return f, ust


def serpis(Y, F, hz, adet=1): pass


# ================================================================ kale
def sv5(Y, kisa=False):
    """Yüksek ana kule, dört yuvarlak burç, surlar, kapı"""
    B, RB, zs = .955, .330, 1.72; sev = talus(.070, .46); ark = not kisa
    # --- burçlar
    for i, (sx, sy, dis_, h) in enumerate(((-1, -1, 225, 2.62), (1, -1, 315, 2.62), (1, 1, 45, 3.02), (-1, 1, 135, 3.02))):
        if kisa and sy > 0: continue
        x, y = sx * B, sy * B; ak = [(h, 1.1, .8)]; f = burc(Y, x, y, RB, -.12, h, dis_, sev, pen=[(-20, 1.02, 1.24, .028), (34, 1.72, 1.94, .028)], akis=ak); sira_blok(Y, yuvarlak((x, y), RB), 2 * math.pi * RB, .47, .040, .014, .08, en=(.12, .2)); burc_ust(Y, x, y, RB, h, .50, dis_, H=1.14 if sy < 0 else 1.10, faz=i * 1.7, pen=4)
    # --- surlar
    d_ = B + .10; kap = Delik(.0, 0.0, 1.06, .285, cerceve=.06, isik=None); L = 2 * (B - RB) + .10; kap.u = L / 2
    if not kisa:
        for p, q in (((d_, -L / 2), (d_, L / 2)), ((L / 2, d_), (-L / 2, d_)), ((-d_, L / 2), (-d_, -L / 2))): sur_duvar(Y, p, q, zs)
    else:
        for p, q in (((d_, -L / 2), (d_, B + .10)), ((d_, d_), (-d_, d_)), ((-d_, d_), (-d_, -L / 2))): sur_duvar(Y, p, q, zs)
        for sx in (-1, 1): kose(Y, sx * d_, d_, sx, 1, -.12, zs, talus(.06, .42))
    # --- kapı: burçların önüne taşan kemerli bölüm
    yk = -(B + .19); zk = 2.02; hk = .60; f = duz((-hk, yk), (1, 0), 2 * hk, talus(.05, .42)); d = Delik(hk, 0, 1.10, .290, cerceve=.07, isik=None); or_(Y, f, 2 * hk, -.12, zk, delik=[d], akis=[(zk, .6, .8)]); kemer(Y, f, d, kal=.082, derin=.13, dis=.022)
    P = Q._yol(d); m = len(P); W = np.linspace(0, -.30, 7); U = np.tile(P[:, 0], 7); V = np.tile(P[:, 1], 7); w = np.repeat(W, m); i = np.arange(m * 6).reshape(6, m)[:, :-1].ravel(); Y.ekle('moloz', f(U, w, V), np.stack([i, i + 1, i + m + 1, i + m], 1), np.stack([U, w, V], 1)); kapi(Y, f, d, w=-.17)
    for sx in (-1, 1): g = duz((hk, yk), (0, 1), .26) if sx > 0 else duz((-hk, yk + .26), (0, -1), .26); or_(Y, g, .26, -.12, zk, akis=[(zk, .6, .8)]); kose(Y, sx * hk, yk, sx, -1, -.12, zk, talus(.05, .42))
    g = duz((-hk, yk), (1, 0), 2 * hk); konsol(Y, g, 2 * hk, zk, .060, .125, .12, .026); sira_blok(Y, g, 2 * hk, zk, .045, .075, .2); mazgal(Y, g, 2 * hk, zk + .045, .185, .155, .110, .062, .11, .09)
    for sx in (-1, 1): g2 = duz((hk, yk), (0, 1), .24) if sx > 0 else duz((-hk, yk + .24), (0, -1), .24); mazgal(Y, g2, .24, zk + .045, .185, .12, .06, .05, .10, .09)
    for u in (.145, 2 * hk - .145): sancak(Y, f, u, 1.80, .20, .58, tohum=u * 9)
    for u in (.115, 2 * hk - .115): mesale(Y, f, u, .92)
    kalkan(Y, f, hk, 1.50, .16)
    # --- ana kule
    K = .70; ky = .10; zt = 4.35 if kisa else 5.30; ak = [(zt, 1.5, .9), (3.2, .8, .4)]
    W_ = lambda L, *p: [Delik(L / 2 + u, v, v + h, g, cerceve=.045) for u, v, h, g in p]; L = 2 * K
    on_ = W_(L, (-.30, 2.72, .25, .052), (.28, 3.10, .25, .052), (0, 3.72, .32, .070)) + ([] if kisa else W_(L, (0, 4.42, .27, .055))); sag = W_(L, (-.26, 2.95, .25, .052), (.30, 3.55, .25, .052)) + ([] if kisa else W_(L, (.38, 4.40, .26, .055)))
    kare(Y, 0, ky, K, K, .3, zt, (on_, sag, W_(L, (.1, 3.2, .25, .052)), W_(L, (.24, 2.85, .25, .052), (-.28, 3.70, .25, .052))), akis=ak)
    for f in yuzler(0, ky, K, K): sira_blok(Y, f, f.L, 3.40 if not kisa else 2.60, .045, .020, .1, akis=.3)
    for f in yuzler(0, ky, K, K): konsol(Y, f, f.L, zt, .085, .128, .16, .028)
    F_ = yuzler(0, ky, K, K); zs_ = zt - .22
    if not kisa: sancak(Y, F_[0], .235, zs_ - .62, .26, .92, .05, 1); sancak(Y, F_[0], 2 * K - .235, zs_ - .62, .26, .92, .05, 2); sancak(Y, F_[1], .62, zs_ - .10, .30, .98, .05, 3)
    else: sancak(Y, F_[1], .62, zs_ - .05, .30, .98, .05, 3)
    K2 = K + .085; ust = 0
    for f in yuzler(0, ky, K2, K2): sira_blok(Y, f, f.L, zt, .05, .012, .20); ust = mazgal(Y, f, f.L, zt + .05, .22, .175, .115, 0, .115, .15)
    _levha_kat(Y, 0, ky, K2 - .02, zt + .03)
    # --- köşe kuleciği (bartizan)
    if not kisa:
        for i, (sx, sy) in enumerate(((-1, -1), (1, -1), (1, 1), (-1, 1))):
            x, y = sx * (K + .02), ky + sy * (K + .02); r = .185; z = zt - .30
            for k in range(4): t = (k + 1) / 4; f = yuvarlak((x, y), r * (.35 + .65 * t)); sira_blok(Y, f, f.L, z - .22 + .055 * k, .053, 0, .1, en=(.07, .12))
            f = yuvarlak((x, y), r); or_(Y, f, f.L, z, zt + .20, halka=True, en=(.07, .15), sira=(.06, .09), akis=[(zt + .2, .5, .6)]); sira_blok(Y, f, f.L, zt + .20, .038, .014, .1, en=(.09, .15)); mazgal(Y, f, f.L, zt + .238, .18, .115, .085, 0, .075, .05, halka=True); _tabla(Y, x, y, r - .02, zt + .24)
            flama(Y, (x, y, zt + .2), boy=.34, en=.13, direk_boy=.72, yon=(1, -.25), faz=i * 2.1)
    # --- çatı katı: basamaklı alınlık
    hx, hy, zb, H = .46, .50, zt + .02, 1.12; zd = zb + .40
    for s, yy in ((0, ky - hy), (1, ky + hy)):
        f = duz((-hx, yy), (1, 0), 2 * hx) if s == 0 else duz((hx, yy), (-1, 0), 2 * hx); D = W_(2 * hx, (0, zd + .10, .34, .075), (-.22, zb + .12, .22, .042), (.22, zb + .12, .22, .042)); k = 7; ad = H / k; al = lambda v: (max(0, math.floor((v - zd) / ad + 1e-6)) * hx / k if v > zd else 0.0, 2 * hx - (max(0, math.floor((v - zd) / ad + 1e-6)) * hx / k if v > zd else 0.0)); or_(Y, f, 2 * hx, zb, zd + H, delik=D, ust=al, sira=(ad / 2, ad / 2), en=(.08, .2)); [pencere(Y, f, q) for q in D]
        for j in range(k):
            for sx in (-1, 1): u = hx + sx * (hx - (j + .5) * hx / k); blok(Y, 'tas2', [(u, -.045, zd + (j + 1) * ad + .012)], [(hx / k / 2 + .008, .062, .014)], f, .006, (1, 1, 1), arka=True, puruz=.003, oyna=.6)
        b = duz((-hx, yy + .10), (1, 0), 2 * hx) if s == 0 else duz((hx, yy - .10), (-1, 0), 2 * hx); sirt(Y, b, 0, 2 * hx, zd, zd + H, 0, ust=al)
    for f in (duz((hx, ky - hy), (0, 1), 2 * hy), duz((-hx, ky + hy), (0, -1), 2 * hy)): or_(Y, f, 2 * hy, zb, zd)
    besik(Y, 0, ky, hx - .02, hy - .06, zd - .02, H - .06, 'y', sacak=.055)
    # --- baca
    bx, by, bz = hx * .52, ky + hy * .42, zd + H * .30; kare(Y, bx, by, .095, .095, bz, zd + H + .30, kose_=False, sira=(.05, .075), en=(.07, .12), akis=[(zd + H + .3, .3, .8)]); [sira_blok(Y, f, f.L, zd + H + .30, .035, .022, .06, en=(.1, .13)) for f in yuzler(bx, by, .095, .095)]
    for sx in (-.042, .042): V, F = _donel(np.array([.036, .034, .030, .026]), np.array([0, .10, .13, .02]) + zd + H + .33, 14, (bx + sx, by)); Y.ekle('moloz', V, F, V)
    Y.baca = (bx, by, zd + H + .50); flama(Y, (0, ky - hy, zd + H), boy=.62, en=.24, direk_boy=.78, yon=(1, -.25), faz=.6, arma=True); Y.tepe = zd + H + .8


def _tabla(Y, x, y, r, z, mat='ahsap1'):
    V, F = _donel(np.array([r, .004]), np.array([z, z]), 24, (x, y)); Y.ekle(mat, V, F, V)


def _levha_kat(Y, cx, cy, h, z): f = eksen((cx - h, cy - h, z), (1, 0, 0), (0, 0, 1), (0, 1, 0)); kalaslar(Y, f, 0, 2 * h, 0, 2 * h, 0, .085, .02)


def kalkan(Y, f, u, v, s=.16):
    """Taşa oyulmuş kalkan: boyalı yüz, altın kule"""
    n, m = 44, 56; U, V = np.meshgrid(np.linspace(-1, 1, n + 1), np.linspace(0, 1, m + 1)); U, V = U.ravel(), V.ravel(); en = np.where(V < .45, 1, np.sqrt(np.clip(1 - ((V - .45) / .55) ** 2, 0, 1)) ** .85); x, z = U * en * s * .5, -V * s * 1.18; w = .020 + .016 * (1 - U * U); i = np.arange((n + 1) * m).reshape(m, n + 1)[:, :-1].ravel()
    a, k = Q._arma(x, z + s * .50, s / .24); C = np.tile(Y.takim * 1.15, (len(U), 1)); C[(np.abs(U) > .86) | (V < .05) | ((V > .45) & (en < .30))] = Q.ALTIN; C[a] = Q.ALTIN; C[k] = Y.takim * .3; Q._bez(Y, f(u + x, w, v + s * .59 + z), np.stack([x, z], 1), C, np.stack([i, i + 1, i + n + 2, i + n + 1], 1))
    blok(Y, 'tas2', [(u, .006, v)], [(s * .62, .014, s * .74)], f, .014, (3, 1, 3), arka=True, puruz=.004, oyna=0)


# ================================================================ sv.1–4: aynı kalenin büyüyen hâli
def _ahsap_kat(Y, cx, cy, hx, hy, z, h, pen=((), (), (), ()), capraz=True):
    """Taş temelin üstüne taşan ahşap kat: döşeme kirişleri, köşe dikmeleri, kalas kaplama, çapraz payandalar"""
    for i in range(7):
        t = -1 + 2 * (i + .5) / 7
        for s in (-1, 1): kiris(Y, (cx + t * hx * .92, cy + s * (hy - .16), z - .025), (cx + t * hx * .92, cy + s * (hy + .035), z - .025), .042, .048, tur=1)
        for s in (-1, 1): kiris(Y, (cx + s * (hx - .16), cy + t * hy * .92, z - .025), (cx + s * (hx + .035), cy + t * hy * .92, z - .025), .042, .048, tur=1)
    F = yuzler(cx, cy, hx, hy)
    for i, f in enumerate(F):
        L = f.L; D = pen[i]; kalaslar(Y, f, .02, L - .02, z + .03, z + h - .02, -.012, .082, .020, delik=D); P = lambda u, v, w=.020: f(np.array(float(u)), np.array(w), np.array(float(v))); N = P(0, 0, 1) - P(0, 0, 0)
        for v in (z + .02, z + h * .5, z + h - .03):
            uc = [0.0] + [x for d in sorted(D, key=lambda d: d.u) if d.v0 - .03 < v < d.v1 + .03 for x in (d.u - d.g - .02, d.u + d.g + .02)] + [L]
            for a, b in zip(uc[::2], uc[1::2]): kiris(Y, P(a, v), P(b, v), .055, .034, ust=N, tur=1)
        for u in [.0, L / 3, 2 * L / 3, L] if not D else [.0, L]: kiris(Y, P(u, z, .012), P(u, z + h, .012), .058, .050, ust=N, tur=1)
        if capraz:
            for a, b in ((.03, L * .30), (L - .03, L * .70)): kiris(Y, P(a, z + .05, .014), P(b, z + h * .47, .014), .042, .026, ust=N, tur=1)
        for d in D:
            pencere_ahsap(Y, f, d)


def pencere_ahsap(Y, f, d):
    """Kalın ahşap kasa, ışıklı cam, yana açık kepenkler"""
    P = lambda u, v, w: f(np.array(float(u)), np.array(float(w)), np.array(float(v))); N = P(0, 0, 1) - P(0, 0, 0); g, m = d.g, (d.v0 + d.v1) / 2
    for a, b in (((d.u - g - .015, d.v0 - .03), (d.u - g - .015, d.v1 + .03)), ((d.u + g + .015, d.v0 - .03), (d.u + g + .015, d.v1 + .03)), ((d.u - g - .05, d.v0 - .015), (d.u + g + .05, d.v0 - .015)), ((d.u - g - .05, d.v1 + .015), (d.u + g + .05, d.v1 + .015))): kiris(Y, P(*a, .026), P(*b, .026), .032, .036, ust=N, tur=1)
    kiris(Y, P(d.u, d.v0, .012), P(d.u, d.v1, .012), .012, .012, ust=N, tur=1); kiris(Y, P(d.u - g, m, .012), P(d.u + g, m, .012), .012, .012, ust=N, tur=1)
    q = np.array([(d.u - g, d.v0), (d.u + g, d.v0), (d.u + g, d.v1), (d.u - g, d.v1)]); Y.ekle('cam', f(q[:, 0], np.full(4, -.02), q[:, 1]), [[0, 1, 2, 3]], np.stack([q[:, 0], 0 * q[:, 0], q[:, 1]], 1), Y.r.random(), .5)
    for s in (-1, 1):
        for k in (.25, .75): kiris(Y, P(d.u + s * (g + .035 + g * k * .95), d.v0 - .01, .040 + .02 * k), P(d.u + s * (g + .035 + g * k * .95), d.v1 + .01, .040 + .02 * k), g * .46, .012, ust=N, tur=0)
    Y.isik.append((P(d.u, m, .05), g))


def _palisat(Y, h=.78, bosluk=.34, tas=0.0, R=1.29):
    """Çevre çiti: sivri kazıklar; önde kapı boşluğu. tas: altındaki taş temelin boyu"""
    g = Y.r
    for i, f in enumerate(yuzler(0, 0, R, R)):
        n = round(2 * R / .083)
        for k in range(n):
            u = (k + .5) * 2 * R / n
            if i == 0 and abs(u - R) < bosluk: continue
            r = .036 + .008 * g.random(); a = f(np.array(u), np.array(-.05 + g.normal() * .004), np.array(tas - .06)); b = a + [g.normal() * .008, g.normal() * .008, h * (.92 + .16 * g.random())]; direk(Y, a, b, r, r * .9, int(g.choice([0, 0, 1, 2])), 9, sivri=.085)
        for v in (tas + h * .34, tas + h * .70):
            for a, b in (((.02, R - bosluk), (R + bosluk, 2 * R - .02)) if i == 0 else ((.02, 2 * R - .02),)): kiris(Y, f(np.array(a), np.array(-.105), np.array(v)), f(np.array(b), np.array(-.105), np.array(v)), .042, .030, tur=1)
        if tas:
            for a, b in (((0, R - bosluk), (R + bosluk, 2 * R)) if i == 0 else ((0, 2 * R),)): g2 = lambda u, w, v, a=a, f=f: f(u + a, w, v); or_(Y, g2, b - a, -.12, tas, 'moloz'); sira_blok(Y, g2, b - a, tas - .01, .035, .012, .13, 'moloz', (.12, .22))
    for s in (-1, 1): direk(Y, (s * bosluk, -R + .05, -.1), (s * bosluk, -R + .05, tas + h + .42), .050, .044, 1, 12); direk(Y, (s * bosluk, -R + .05, tas + h + .42), (s * bosluk, -R + .05, tas + h + .47), .056, .03, 1, 12)
    kiris(Y, (-bosluk - .12, -R + .05, tas + h + .30), (bosluk + .12, -R + .05, tas + h + .30), .07, .06, tur=1)


def sv1(Y):
    """Ahşap çitin içinde, taş temelli gözetleme evi"""
    hx, hy, cy, z1 = .80, .72, .12, 1.22; d = Delik(hx, 0, .92, .20, cerceve=.055, isik=None); L = 2 * hx
    F = kare(Y, 0, cy, hx, hy, -.12, z1, ((d,), (Delik(.45, .58, .80, .05, cerceve=.04), Delik(1.0, .58, .80, .05, cerceve=.04)), (), (Delik(.7, .58, .80, .05, cerceve=.04),)), talus(.06, .40), mat='moloz'); kemer(Y, F[0], d, kal=.065, derin=.12, dis=.016); kapi(Y, F[0], d, w=-.05, kanat=1)
    kx, ky_, h = hx + .11, hy + .11, 1.02; W_ = lambda L, *u: [Delik(x, z1 + .40, z1 + .72, .075, kemer=False) for x in u]; _ahsap_kat(Y, 0, cy, kx, ky_, z1, h, (W_(0, kx - .30, kx + .30), W_(0, ky_), W_(0, kx), W_(0, ky_)))
    z2 = z1 + h; H = .98; besik(Y, 0, cy, kx, ky_ + .05, z2 - .02, H, 'y', sacak=.13)
    for s, y in ((0, cy - ky_ + .02), (1, cy + ky_ - .02)): _alinlik(Y, 0, y, kx, z2 - .03, H, s)
    _baca(Y, .42, cy + .34, z2 + .30, z2 + H + .28); flama(Y, (0, cy - ky_ - .02, z2 + H - .02), boy=.56, en=.22, direk_boy=.62, yon=(1, -.25), arma=True); sancak(Y, F[0], .24, z1 - .10, .20, .56, .05); sancak(Y, F[0], L - .24, z1 - .10, .20, .56, .05, 2); mesale(Y, F[0], hx - .33, .72); mesale(Y, F[0], hx + .33, .72); _palisat(Y); Y.tepe = z2 + H + .6


def _alinlik(Y, cx, y, hx, z, H, arka, dal=0.0):
    f = duz((cx - hx, y), (1, 0), 2 * hx) if not arka else duz((cx + hx, y), (-1, 0), 2 * hx); ust = lambda u: z + H * (1 - abs(u - hx) / hx) - .02; kalaslar(Y, f, .03, 2 * hx - .03, z, z + H, -.012, .08, .020, ust=ust); P = lambda u, v, w=.024: f(np.array(float(u)), np.array(w), np.array(float(v))); N = P(0, 0, 1) - P(0, 0, 0)
    for a, b in (((0, z + .02), (hx, z + H - .01)), ((2 * hx, z + .02), (hx, z + H - .01)), ((.02, z + .03), (2 * hx - .02, z + .03)), ((hx, z), (hx, z + H - .05)), ((hx * .45, z + H * .42), (hx * 1.55, z + H * .42))): kiris(Y, P(*a), P(*b), .055, .036, ust=N, tur=1)
    d = Delik(hx, z + H * .14, z + H * .36, .055, kemer=False); pencere_ahsap(Y, f, d)


def _baca(Y, x, y, z0, z1, r=.085):
    kare(Y, x, y, r, r, z0, z1, kose_=False, sira=(.05, .075), en=(.07, .12), akis=[(z1, .3, .8)], mat='moloz'); [sira_blok(Y, f, f.L, z1, .035, .020, .055, en=(.1, .13)) for f in yuzler(x, y, r, r)]; V, F = _donel(np.array([.040, .038, .034, .028]), np.array([0, .10, .12, .02]) + z1 + .03, 14, (x, y)); Y.ekle('moloz', V, F, V); Y.baca = (x, y, z1 + .18)


def sv2(Y):
    """Taş kat yükselir, ahşap kat mazgallı galeriye döner; çitin altına taş temel gelir"""
    h_, cy, z1 = .80, .10, 1.98; d = Delik(h_, 0, .96, .21, cerceve=.055, isik=None); P = lambda *q: [Delik(u, v, v + .25, .050, cerceve=.045) for u, v in q]
    F = kare(Y, 0, cy, h_, h_, -.12, z1, ([d] + P((.42, 1.28), (1.18, 1.28)), P((.5, 1.2), (1.1, 1.2)), P((.8, 1.2)), P((.8, 1.2))), talus(.07, .45), akis=[(z1, .9, .6)]); kemer(Y, F[0], d, kal=.068, derin=.12, dis=.018); kapi(Y, F[0], d, w=-.05, kanat=1)
    [sira_blok(Y, f, f.L, 1.08, .040, .016, .08, akis=.3) for f in F]; k = h_ + .15; h = .92; _payanda(Y, 0, cy, h_, k, z1); W_ = lambda: [Delik(u, z1 + .42, z1 + .68, .055, kemer=False) for u in (.35, k, 2 * k - .35)]; _ahsap_kat(Y, 0, cy, k, k, z1, h, (W_(), W_(), W_(), W_()), capraz=True)
    z2 = z1 + h; kirma(Y, 0, cy, k, k, z2 - .02, 1.16, .13); _baca(Y, .40, cy + .40, z2 + .25, z2 + 1.12); flama(Y, (0, cy, z2 + 1.10), boy=.62, en=.24, direk_boy=.66, yon=(1, -.25), arma=True)
    sancak(Y, F[0], h_, z1 - .06, .26, .66, .05, 1); sancak(Y, F[1], h_, z1 - .06, .26, .66, .05, 2); mesale(Y, F[0], h_ - .34, .74); mesale(Y, F[0], h_ + .34, .74); _palisat(Y, .66, .36, .24); Y.tepe = z2 + 1.7


def _payanda(Y, cx, cy, h, k, z):
    for i, f in enumerate(yuzler(cx, cy, h, h)):
        for u in np.linspace(.10, 2 * h - .10, 6): a, b = (f(np.array(u), np.array(w), np.array(v)) for w, v in ((-.01, z - .34), (k - h - .01, z - .03))); kiris(Y, a, b, .045, .045, tur=1)


def sv3(Y):
    """Mazgallı taş kule; önünde iki alçak burçla taş çevre duvarı"""
    K, ky, zt = .78, .18, 3.12; P = lambda *q: [Delik(K + u, v, v + h, g, cerceve=.045) for u, v, h, g in q]; ak = [(zt, 1.2, .9), (1.75, .7, .4)]
    F = kare(Y, 0, ky, K, K, -.12, zt, (P((-.34, 1.30, .25, .050), (.34, 1.30, .25, .050), (0, 2.10, .34, .075)), P((-.3, 1.4, .25, .05), (.25, 2.2, .27, .055)), P((0, 2.1, .27, .055)), P((0, 1.9, .27, .055))), talus(.06, .4), akis=ak)
    [sira_blok(Y, f, f.L, 1.80, .042, .018, .1, akis=.3) for f in F]; [konsol(Y, f, f.L, zt, .085, .130, .16, .028) for f in F]; k = K + .085
    for f in yuzler(0, ky, k, k): sira_blok(Y, f, f.L, zt, .05, .012, .20); mazgal(Y, f, f.L, zt + .05, .22, .180, .118, 0, .115, .15)
    _levha_kat(Y, 0, ky, k - .02, zt + .03); hx = .50; zb = zt + .04; _ahsap_kat(Y, 0, ky, hx, hx, zb, .46, ((Delik(hx, zb + .16, zb + .36, .06, kemer=False),), (Delik(hx, zb + .16, zb + .36, .06, kemer=False),), (), ()), capraz=False); kirma(Y, 0, ky, hx, hx, zb + .44, .92, .10); _baca(Y, .27, ky + .27, zb + .55, zb + 1.28, .075); flama(Y, (0, ky, zb + 1.32), boy=.60, en=.24, direk_boy=.60, yon=(1, -.25), arma=True)
    sancak(Y, F[0], .235, 2.92, .27, .96, .05, 1); sancak(Y, F[0], 2 * K - .235, 2.92, .27, .96, .05, 2); sancak(Y, F[1], .50, 2.92, .30, .98, .05, 3)
    # çevre duvarı
    B, R, zs = 1.02, .270, .92; L = 2 * (B - R) + .08; d_ = B + .10
    for i, (sx, dis_) in enumerate(((-1, 225), (1, 315))): x, y = sx * B, -B; burc(Y, x, y, R, -.12, 1.22, dis_, talus(.06, .4), pen=[(0, .62, .82, .026)], akis=[(1.2, .7, .7)]); burc_ust(Y, x, y, R, 1.22, .40, dis_, H=.86, faz=i * 1.7, pen=3)
    yk = -(B + .02); hk = .75; f = duz((-hk, yk), (1, 0), 2 * hk, talus(.05, .4)); d = Delik(hk, 0, .96, .26, cerceve=.065, isik=None); or_(Y, f, 2 * hk, -.12, 1.20, delik=[d], akis=[(1.2, .6, .7)]); kemer(Y, f, d, kal=.075, derin=.14, dis=.02); kapi(Y, f, d, w=-.09); b = duz((hk, yk + .22), (-1, 0), 2 * hk); or_(Y, b, 2 * hk, -.05, 1.2, 'moloz', delik=[d]); g = duz((-hk, yk), (1, 0), 2 * hk); konsol(Y, g, 2 * hk, 1.20, .05, .115, .10, .022); sira_blok(Y, g, 2 * hk, 1.20, .04, .06, .28); mazgal(Y, g, 2 * hk, 1.24, .16, .15, .10, .05, .095, .08); kalkan(Y, f, hk, 1.09, .11); mesale(Y, f, hk - .40, .74); mesale(Y, f, hk + .40, .74)
    for p, q in (((d_, -B + R - .04), (d_, d_)), ((d_, d_), (-d_, d_)), ((-d_, d_), (-d_, -B + R - .04))): sur_duvar(Y, p, q, zs, .17)
    for sx in (-1, 1): kose(Y, sx * d_, d_, sx, 1, -.12, zs, talus(.06, .42))
    Y.tepe = zb + 1.9


def sv4(Y): sv5(Y, kisa=True)


# ================================================================ savunma kuleleri (tek hücre)
def _platform(Y, h, z, kalin=.03): _levha_kat(Y, 0, 0, h, z); [kiris(Y, (-h * .98, t * h, z - .035), (h * .98, t * h, z - .035), .05, .045, tur=1) for t in (-.8, -.27, .27, .8)]


def def_archer(Y):
    """Okçu kulesi: taş gövde, taşan ahşap galeri, dik kiremit çatı"""
    h, z = .385, 1.50; F = kare(Y, 0, 0, h, h, -.10, z, tuple([Delik(h, .55, .83, .024, cerceve=.04), ] for _ in range(4)), talus(.065, .36), akis=[(z, .8, .6)]); k = .505; _payanda(Y, 0, 0, h, k, z + .02); _platform(Y, k, z + .06)
    for i, f in enumerate(yuzler(0, 0, k, k)):
        kalaslar(Y, f, .02, 2 * k - .02, z + .02, z + .40, -.01, .078, .020); P = lambda u, v, w=.018: f(np.array(float(u)), np.array(w), np.array(float(v))); N = P(0, 0, 1) - P(0, 0, 0)
        for v in (z + .05, z + .40): kiris(Y, P(0, v), P(2 * k, v), .050, .036, ust=N, tur=1)
        kiris(Y, P(0, z - .02, -.02), P(0, z + 1.17, -.02), .056, .056, ust=N, tur=1); kiris(Y, P(k, z + .4, -.02), P(k, z + 1.14, -.02), .040, .040, ust=N, tur=1); kiris(Y, P(0, z + 1.14, -.02), P(2 * k, z + 1.14, -.02), .05, .05, ust=N, tur=1)
        for a, b in ((.02, .20), (2 * k - .02, 2 * k - .20)): kiris(Y, P(a, z + .96, -.02), P(b, z + 1.12, -.02), .034, .034, ust=N, tur=1)
        if i < 2: sancak(Y, F[i], h, z - .12, .22, .50, .05, i)
        for u in (.26, 2 * k - .26): kalkancik(Y, f, u, z + .22, .105, .034)
    kirma(Y, 0, 0, k - .02, k - .02, z + 1.16, .74, .05, adim=.056); flama(Y, (0, 0, z + 1.86), boy=.46, en=.18, direk_boy=.46, yon=(1, -.25)); _okluk(Y, .28, .24, z + .09); _okluk(Y, -.30, .30, z + .09); Y.tepe = z + 2.35; Y.govde = z + .08


def kalkancik(Y, f, u, v, r, w):
    """Yuvarlak asker kalkanı: takım boyası, demir göbek"""
    n, m = 32, 8; T_ = np.linspace(0, 2 * math.pi, n + 1)[:-1]; q = np.linspace(0, 1, m + 1); U = (np.cos(T_)[None] * q[:, None] * r).ravel(); V = (np.sin(T_)[None] * q[:, None] * r).ravel(); W = np.repeat(w + .016 * (1 - q * q), n); i, j = np.meshgrid(np.arange(m), np.arange(n), indexing='ij'); k = (j + 1) % n; F = np.stack([i * n + j, i * n + k, (i + 1) * n + k, (i + 1) * n + j], -1).reshape(-1, 4)
    a = np.tile(T_, m + 1); C = np.where((np.floor(a / (math.pi / 2)) % 2 == 0)[:, None], Y.takim * 1.2, np.array([.36, .33, .27])); C[np.repeat(q, n) > .90] = (.05, .045, .04); Q._bez(Y, f(u + U, W, v + V), np.stack([U, V], 1), C, F); p = lambda x: f(np.array(u), np.array(x), np.array(v)); civi(Y, p(w + .018), p(1.) - p(0.), .020)


def _okluk(Y, x, y, z, n=11):
    """Ok dolu fıçı"""
    fici(Y, x, y, .055, .15, z); g = Y.r
    for _ in range(n): a = g.random() * 6.28; q = .035 * g.random() ** .5; o = np.array([x + math.cos(a) * q, y + math.sin(a) * q, z + .04]); b = o + [g.normal() * .02, g.normal() * .02, .24]; direk(Y, o, b, .0035, .0035, 2, 5); [Y.ekle('bez', np.array([b - [0, 0, .06], b - [0, 0, .005], b + np.array([math.cos(t), math.sin(t), 0]) * .012 - [0, 0, .010], b + np.array([math.cos(t), math.sin(t), 0]) * .012 - [0, 0, .055]]), [[0, 1, 2, 3]], np.zeros((4, 3)), boya=(.5, .47, .4)) for t in (0, 2.1, 4.2)]


def def_fire(Y):
    """Ateş kulesi: yuvarlak, isli taş; tepede demir mangal ve zift kazanı"""
    R, z = .405, 1.42; f = burc(Y, 0, 0, R, -.10, z, 0, talus(.065, .36), pen=[(a, .55, .80, .024) for a in (270, 0, 90, 180)], akis=[(z, 1.2, 1.0)]); sira_blok(Y, yuvarlak((0, 0), R), 2 * math.pi * R, .98, .040, .016, .08, en=(.12, .2)); konsol(Y, f, 2 * math.pi * R, z, .075, .115, .14, .025); R2 = R + .08; g = yuvarlak((0, 0), R2); sira_blok(Y, g, g.L, z, .045, .01, .12, en=(.12, .2)); mazgal(Y, g, g.L, z + .045, .20, .165, .105, 0, .10, .11, halka=True); _tabla(Y, 0, 0, R2 - .03, z + .05)
    Y.yanik.append(((0, 0, z + .15), .62, .75)); c = np.array([0, 0, z + .06])
    for a in np.arange(6) * math.pi / 3 + .3: d = np.array([math.cos(a), math.sin(a), 0]); boru(Y, 'demir', [c + d * .20, c + d * .13 + [0, 0, .17], c + d * .17 + [0, 0, .30], c + d * .245 + [0, 0, .46], c + d * .225 + [0, 0, .52]], .0095, 7)
    for r, v in ((.135, .17), (.175, .30), (.245, .45)): t = np.linspace(0, 2 * math.pi, 33); boru(Y, 'demir', np.stack([r * np.cos(t), r * np.sin(t), 0 * t + c[2] + v], 1), .0085, 7)
    V, F = _donel(np.array([.002, .12, .165]), np.array([.17, .175, .29]) + c[2], 24, (0, 0)); Y.ekle('demir', V, F, V)
    for i in range(12): a = Y.r.random() * 6.28; q = Y.r.random() * .11; direk(Y, (math.cos(a) * q, math.sin(a) * q, c[2] + .20 + .05 * Y.r.random()), (-math.cos(a) * .10, math.sin(a + 1) * .12, c[2] + .36 + .10 * Y.r.random()), .020, .017, 1, 8)
    Y.ates = [np.array([0, 0, c[2] + .36, .62])]; Y.tepe = z + 1.2; Y.govde = z + .07
    for i, (x, w) in enumerate(((0, 270), (0, 0))): u = math.radians(w) * R; F2 = duz((-.6, -R), (1, 0), 1.2) if i == 0 else duz((R, -.6), (0, 1), 1.2); sancak(Y, F2, .6 + (.0), z - .10, .20, .46, .035, i)
    flama(Y, (-R2 * .66, R2 * .66, z + .2), boy=.42, en=.17, direk_boy=.80, yon=(1, -.25))


def def_double(Y):
    """Çift okçu kulesi: yüksek ana kule, önünde konsollu ikinci balkon"""
    h, z = .385, 2.22; b = Delik(h, 1.24, 1.66, .10, cerceve=.05, isik=None); F = kare(Y, 0, 0, h, h, -.10, z, ([Delik(h, .42, .70, .024, cerceve=.04), Delik(h, 1.24, 1.62, .085, cerceve=.045)], [Delik(h, .42, .70, .024, cerceve=.04), Delik(h, 1.62, 1.90, .024, cerceve=.04)], [Delik(h, 1.3, 1.58, .024, cerceve=.04)], [Delik(h, 1.3, 1.58, .024, cerceve=.04)]), talus(.065, .36), akis=[(z, 1.0, .8), (1.1, .6, .5)])
    [konsol(Y, f, f.L, z, .080, .118, .14, .025) for f in F]; k = h + .08; [(sira_blok(Y, f, f.L, z, .045, .012, .16), mazgal(Y, f, f.L, z + .045, .20, .160, .105, 0, .105, .11)) for f in yuzler(0, 0, k, k)]; _levha_kat(Y, 0, 0, k - .02, z + .03)
    y0, y1, w, zb = -h, -h - .36, .36, 1.16                    # balkon
    for x in (-w + .05, 0, w - .05): kiris(Y, (x, y0 + .06, zb - .03), (x, y1 - .02, zb - .03), .05, .05, tur=1); kiris(Y, (x, y0 + .01, zb - .36), (x, y1 + .05, zb - .05), .042, .042, tur=1)
    kalaslar(Y, eksen((-w, y1 - .02, zb), (1, 0, 0), (0, 0, 1), (0, 1, 0)), 0, 2 * w, 0, .37, 0, .08, .02)
    for f, L in ((duz((-w, y1), (1, 0), 2 * w), 2 * w), (duz((w, y1), (0, 1), .36), .36), (duz((-w, y0), (0, -1), .36), .36)):
        kalaslar(Y, f, .02, L - .02, zb + .0, zb + .30, -.01, .075, .018); P = lambda u, v, q=.016: f(np.array(float(u)), np.array(q), np.array(float(v))); N = P(0, 0, 1) - P(0, 0, 0); [kiris(Y, P(0, v), P(L, v), .044, .032, ust=N, tur=1) for v in (zb + .03, zb + .31)]; [kiris(Y, P(u, zb - .02, -.015), P(u, zb + .36, -.015), .046, .046, ust=N, tur=1) for u in (0, L)]
        if L > .5: [kalkancik(Y, f, u, zb + .165, .095, .030) for u in (.16, L / 2, L - .16)]
    sancak(Y, F[1], h, z - .16, .24, .62, .05, 1); sancak(Y, F[0], h, z - .13, .20, .36, .05, 2); flama(Y, (-k * .72, k * .72, z + .1), boy=.48, en=.19, direk_boy=.86, yon=(1, -.25)); _okluk(Y, .22, .24, z + .06); _okluk(Y, -w + .10, y1 + .09, zb + .02, 8); Y.tepe = z + 1.0; Y.govde = z + .05


def def_catapult(Y):
    """Mancınık kulesi: geniş, köşeli taş gövde; tepede burulmalı mancınık"""
    h, z = .445, 1.42; F = kare(Y, 0, 0, h, h, -.10, z, tuple([Delik(h - .16, .60, .84, .024, cerceve=.04), Delik(h + .16, .60, .84, .024, cerceve=.04)] for _ in range(4)), talus(.06, .40), akis=[(z, .8, .6)], sira=(.085, .125), en=(.12, .27)); [sira_blok(Y, f, f.L, .46, .042, .016, .08) for f in F]; [konsol(Y, f, f.L, z, .070, .128, .13, .028) for f in F]; k = h + .07; [(sira_blok(Y, f, f.L, z, .045, .012, .16), mazgal(Y, f, f.L, z + .045, .12, .175, .15, 0, .10, .07)) for f in yuzler(0, 0, k, k)]; _levha_kat(Y, 0, 0, k - .02, z + .03)
    mancinik(Y, (0, .02, z + .055), 1.0); [sancak(Y, F[i], h, z - .16, .24, .56, .05, i) for i in (0, 1)]; [kaya_top(Y, x, y, z + .10) for x, y in ((.32, -.30), (.24, -.33), (.33, -.21), (.285, -.275))]; flama(Y, (-k * .78, k * .78, z + .1), boy=.42, en=.17, direk_boy=.70, yon=(1, -.25)); Y.tepe = z + 1.1; Y.govde = z + .05


def kaya_top(Y, x, y, z, r=.052): V, F = _donel(np.sin(np.linspace(.02, math.pi - .02, 9)) * r, z - np.cos(np.linspace(.02, math.pi - .02, 9)) * r, 14, (x, y)); V = V + Y.r.normal(0, r * .03, V.shape); Y.ekle('moloz', V, F, V, Y.r.random(), Y.r.random())


def mancinik(Y, o, s=1.0):
    """Burulmalı mancınık: şasi, dikmeler, halat bobini, kaşık kol, tekerler. Kol −Y'ye atar"""
    o = np.array(o, float); K = lambda a, b, e, k, **q: kiris(Y, o + np.array(a) * s, o + np.array(b) * s, e * s, k * s, tur=q.pop('tur', 0), **q); D = lambda a, b, r0, r1, **q: direk(Y, o + np.array(a) * s, o + np.array(b) * s, r0 * s, r1 * s, **q)
    for x in (-.17, .17):
        K((x, -.36, .085), (x, .36, .085), .055, .075); K((x, -.10, .12), (x, -.07, .50), .052, .058); K((x, -.32, .12), (x, -.08, .46), .040, .044); K((x, .14, .12), (x, -.06, .44), .040, .044)
        for y in (-.26, .26): _teker(Y, o + np.array([x + math.copysign(.052, x), y, .082]) * s, .082 * s)
        for y, zz in ((-.07, .47), (-.30, .10), (.12, .10)): blok(Y, 'demir', [(0, 0, 0)], [(.034 * s, .036 * s, .012 * s)], eksen(o + np.array([x, y, zz]) * s, (1, 0, 0), (0, 1, 0), (0, 0, 1)), .003, (1, 1, 1), arka=True, puruz=0, oyna=0)
    for y, zz in ((-.33, .085), (.33, .085), (.02, .085)): K((-.20, y, zz), (.20, y, zz), .055, .05, tur=1)
    K((-.21, -.085, .50), (.21, -.085, .50), .060, .060, tur=1); D((-.20, .02, .155), (.20, .02, .155), .050, .050, tur=1)
    t = np.linspace(0, 2 * math.pi * 13, 260); boru(Y, 'halat', np.stack([o[0] + s * (-.13 + .26 * t / t[-1]), o[1] + s * (.02 + .060 * np.cos(t)), o[2] + s * (.155 + .060 * np.sin(t))], 1), .0095 * s, 6)
    D((0, .02, .155), (0, .40, .40), .026, .020, tur=2); V, F = _donel(np.array([.004, .045, .066, .070, .062, .040, .003]) * s, np.array([-.012, -.008, .014, .034, .034, .010, .006]) * s, 18, (0, 0)); a = math.radians(33); R = np.array([[1, 0, 0], [0, math.cos(a), -math.sin(a)], [0, math.sin(a), math.cos(a)]]); V = V @ R.T + o + np.array([0, .455, .44]) * s; Y.ekle('ahsap1', V, F, V); kaya_top(Y, *(o + np.array([0, .447, .480]) * s), .043 * s)
    D((-.23, .29, .135), (.23, .29, .135), .024, .024, tur=1); [D((sx * .225, .29 + dy, .135 + dz), (sx * .225, .29 - dy, .135 - dz), .010, .010, tur=2) for sx in (-1, 1) for dy, dz in ((.085, 0), (0, .085))]; boru(Y, 'halat', [o + np.array(p) * s for p in ((0, .29, .16), (0, .33, .27), (0, .36, .365))], .008 * s, 6)


def _teker(Y, c, r):
    """Dolu tahta teker, demir çember"""
    f = lambda u, w, v: np.stack([c[0] + v, c[1] + (r + w) * np.cos(u), c[2] + (r + w) * np.sin(u)], -1); blok(Y, 'demir', [(0, 0, 0)], [(math.pi, r * .06, r * .20)], f, .002, (22, 1, 1), arka=True, puruz=0, oyna=0)
    for sx in (-1, 1): t = np.linspace(0, 2 * math.pi, 25)[:-1]; P = np.vstack([np.stack([0 * t + c[0] + sx * r * .16, c[1] + r * .97 * np.cos(t), c[2] + r * .97 * np.sin(t)], 1), [[c[0] + sx * r * .20, c[1], c[2]]]]); i = np.arange(24); Y.ekle('ahsap0', P, np.stack([i, (i + 1) % 24, np.full(24, 24), np.full(24, 24)], 1), P[:, [1, 0, 2]])
    civi(Y, [(c[0] + sx * r * .22, c[1], c[2]) for sx in (-1, 1)], (1, 0, 0), r * .20)


# ================================================================ surlar (hücre 1,0 m; kol = merkezden kenara yarım hücre)
YON = {'px': 0.0, 'py': 90.0, 'nx': 180.0, 'ny': 270.0}
SIRA = [.10, .088, .108, .092, .100, .094, .098, .10]            # bütün modüllerde aynı sıra: taşlar komşu hücreye kenetlenir


def _don2(f, der):
    a = math.radians(der); c, s = math.cos(a), math.sin(a); D = np.array([[c, s, 0], [-s, c, 0], [0, 0, 1]]); return lambda u, w, v: f(u, w, v) @ D


def wall_stone_arm(Y, yon='px', L=.5):
    """Mazgallı alçak sur kolu: iki yüz kenetli örgü, üstte yürüyüş taşı, dışta dişler"""
    der, kal, g = YON[yon], .155, Y.r; son = .055 if yon in ('px', 'py') else -.055
    for yuz in (-1, 1):
        f = _don2(eksen((0, yuz * kal, 0), (1, 0, 0), (0, yuz, 0), (0, 0, 1)), der); C, H, v = [], [], -.10; e_ = talus(.045, .34); h_ = lambda u, w, v, f=f: f(u, w + e_(v), v)
        for i, h in enumerate([.10] + SIRA):
            x, b = 0.0, L + son * (1 if i % 2 else -1)
            while x < b - 1e-4: e = .11 + .13 * g.random(); e = b - x if b - x - e < .08 else e; C.append((x + e / 2, -.022 + .006 * (g.random() - .35), v + h / 2)); H.append((e / 2 - .0028, .022, h / 2 - .0028)); x += e
            v += h
        blok(Y, 'tas', C, H, h_, .0095, (2, 1, 1), puruz=.0044, leke=lambda u, z: np.clip(1 - (.78 - z) / .6, 0, 1) * .7, oyna=.5, dus=False); sirt(Y, h_, 0, L, -.10, v, -.011, dus=False); Q.deri(Y, h_, 0, L, -.10, v, .002)
    f = _don2(eksen((0, 0, 0), (1, 0, 0), (0, -1, 0), (0, 0, 1)), der); sira_blok(Y, f, L, .775, .042, kal + .022, 2 * kal + .044, 'tas2', (.15, .22)); C, H = [], []
    for u in (.25, .44): blok(Y, 'tas', [(u, w, z) for w, z in ((.095, .865), (.095, .955))], [(.056 * (.96 + .08 * g.random()), .055, .044)] * 2, f, .010, (2, 1, 1), arka=True, puruz=.0046, oyna=.8, leke=lambda u, z: 0 * u + .3); blok(Y, 'tas2', [(u, .095, 1.012)], [(.066, .068, .016)], f, .008, (2, 2, 1), arka=True, puruz=.003, oyna=.8)
    blok(Y, 'tas', [(u, .095, .835) for u in (.125, .375)], [(.122, .052, .024)] * 2, f, .008, (2, 1, 1), arka=True, puruz=.004, oyna=.3)


def wall_stone_post(Y):
    """Ara ayak: suru taşıyan payandalı kalın bölüm"""
    h, z = .200, 1.05; kare(Y, 0, 0, h, h, -.10, z, sev=talus(.045, .34), akis=[(z, .7, .7)], sira=(.085, .115), en=(.10, .22)); k = h + .022; [sira_blok(Y, f, f.L, z, .045, .012, .20, en=(.2, .24)) for f in yuzler(0, 0, h, h)]; kirma(Y, 0, 0, h - .02, h - .02, z + .055, .155, .05, adim=.045)


def wall_stone_ara(Y):
    """Düz giden surda ince payanda: çatısız, üstü mazgal dişi"""
    h, z = .175, .80; kare(Y, 0, 0, h, h, -.10, z, sev=talus(.040, .34), akis=[(z, .6, .6)], sira=(.085, .115), en=(.10, .20)); [sira_blok(Y, f, f.L, z, .045, .010, .18, en=(.17, .2)) for f in yuzler(0, 0, h, h)]
    blok(Y, 'tas', [(0, 0, z + .115), (0, 0, z + .205)], [(.098, .062, .044)] * 2, eksen((0, 0, 0), (1, 0, 0), (0, -1, 0), (0, 0, 1)), .010, (2, 1, 1), arka=True, puruz=.0046, oyna=.8); blok(Y, 'tas2', [(0, 0, z + .262)], [(.112, .076, .018)], eksen((0, 0, 0), (1, 0, 0), (0, -1, 0), (0, 0, 1)), .008, (2, 2, 1), arka=True, puruz=.003, oyna=.6)


def wall_stone_burc(Y):
    """Sur köşesi: külahlı yuvarlak burç"""
    R = .30; f = burc(Y, 0, 0, R, -.10, 1.34, 0, talus(.055, .36), pen=[(a, .62, .86, .024) for a in (300, 30, 120, 210)], akis=[(1.34, .8, .8)]); sira_blok(Y, yuvarlak((0, 0), R), 2 * math.pi * R, .775, .042, .016, .08, en=(.12, .2)); burc_ust(Y, 0, 0, R, 1.34, .42, 285, H=.92, pen=4); Y.tepe = 3.3


def wall_wood_arm(Y, yon='px', L=.5):
    der = math.radians(YON[yon]); d, q = np.array([math.cos(der), math.sin(der), 0]), np.array([-math.sin(der), math.cos(der), 0]); g = Y.r
    for i in range(6): u = (i + .5) * L / 6; r = .040 + .005 * g.random(); a = d * u + q * g.normal() * .004 - [0, 0, .08]; direk(Y, a, a + [g.normal() * .008, g.normal() * .008, 1.06 + .11 * g.random()], r, r * .92, int(g.choice([0, 0, 1, 2])), 11, sivri=.11)
    for z in (.34, .78): kiris(Y, d * -.0 + q * .055 + [0, 0, z], d * L + q * .055 + [0, 0, z], .055, .034, tur=1); [boru(Y, 'halat', [d * u + q * (.0 + .046 * math.cos(t)) + [0, 0, z + .034 * math.sin(t)] for t in np.linspace(0, 6.3, 14)], .0062, 5) for u in (L * .25, L * .75)]
    a = d * (L * .5) + q * .30 - [0, 0, .04]; direk(Y, a, d * (L * .5) + q * .05 + [0, 0, .70], .026, .022, 1, 9)


def wall_wood_post(Y): direk(Y, (0, 0, -.1), (0, 0, 1.30), .066, .060, 1, 14, sivri=.10); [boru(Y, 'halat', np.stack([.069 * np.cos(t), .069 * np.sin(t), z + t / t[-1] * .05], 1), .008, 6) for z in (.32, .76) for t in [np.linspace(0, 6.283 * 4, 60)]]


# ================================================================ çevre: bina yere oturmuş dursun
# Otomatik kapılar (server/auto_gate.js): hat model X'i boyunca, kapı −Y'ye bakar. Adın sonu kapının oyunda baktığı yön: _gy ekranda sola-aşağı, _gx sağa-aşağı
# Kanatlar gövdeden ayrı parçadır (kanat_*): menteşe başlangıç noktasında, kapalıyken +X'e uzanır, dışa (−Y'ye) açılır. Yerleri KANAT'ta: kuşbakışı kareleri (kus.py) ve komutan gözü (fp_yapi.py) aynı sayıları okur
KG = {'stone': (.285, 1.46), 'wood': (.325, 1.46), 'tower': (.250, 1.20)}          # geçidin yarı eni, tepe yüksekliği
KY = {'stone': .262, 'wood': .150, 'tower': .600}                                  # kanat düzleminin merkeze uzaklığı


def _gecit(Y, f, d, derin, kapak=False):
    """Kemerli geçidin iç yüzü; kapak: dibi ve arkası kapalı (kuşbakışında kulenin karanlık içi)"""
    P = np.array(Q._yol(d, 18), float); mal = 'moloz' if Q.SADE else 'harc'; m = len(P); k = 7
    if Q.SADE: P[:, 0] = d.u + (P[:, 0] - d.u) * (1 - .010 / d.g); P[:, 1] -= np.where(P[:, 1] > d.v1 - d.g, .008, 0)          # komutan gözü: örgü taşlarının uçları yüzeye karışıp leke yapmasın
    W = np.repeat(np.linspace(-.02, -derin, k), m); U, V = np.tile(P[:, 0], k), np.tile(P[:, 1], k); i = np.arange(m * (k - 1)).reshape(k - 1, m)[:, :-1].ravel(); F = np.stack([i, i + 1, i + m + 1, i + m], 1)
    if Q.SADE:          # yüzler geçidin içine baksın: dışa bakan yüz sadeleştirmede ya silinir ya ters kalır
        S = f(U, W, V); o = S[F].mean(1); n = np.cross(S[F[:, 1]] - S[F[:, 0]], S[F[:, 2]] - S[F[:, 0]]); e = f(np.full(len(F), float(d.u)), W[F].mean(1), np.minimum(V[F].mean(1), d.v1 - d.g))
        if np.einsum('ij,ij->i', n, e - o).sum() < 0: F = F[:, ::-1]
    Y.ekle(mal, f(U, W, V), F, np.stack([W, U, V], 1) if Q.SADE else np.stack([U, W, V], 1), dus=False); Y.dus('harc', f(U, W, V), F, 'deri')
    if kapak:
        a, b = d.u - d.g, d.u + d.g
        for q in ([(a, -.0, .012), (b, -.0, .012), (b, -derin, .012), (a, -derin, .012)], [(a, -derin, 0), (b, -derin, 0), (b, -derin, d.v1), (a, -derin, d.v1)]): q = np.array(q, float); Y.ekle('moloz', f(q[:, 0], q[:, 1], q[:, 2]), np.array([[0, 1, 2, 3]]), q, dus=False)


def kanat(Y, tip, sol=True):
    """Tek kanat: kalın kalaslar, sivri uçlu demir menteşe kuşakları, iri perçinler, halka; arkasında çapraz kuşak. sol: +X'e uzanır, sağ: −X'e"""
    g, v1 = KG[tip]; vs = v1 - g; tam = g; g -= .006; kem = tip != 'wood'; f = eksen((0 if sol else -g, 0, 0), (1, 0, 0), (0, -1, 0), (0, 0, 1)); m = lambda u: u if sol else g - u; boy = lambda u: vs + math.sqrt(max(0, tam * tam - (tam - u) ** 2)) - .012 if kem else v1 - .012
    n = 6 if kem else 4; e = g / n; P = lambda u, w, v: f(np.array(float(m(u))), np.array(float(w)), np.array(float(v))); on = P(0, 1, 0) - P(0, 0, 0)
    for i in range(n): u = (i + .5) * e; kiris(Y, P(u, 0, .025), P(u, 0, max(.2, boy(u + e * .30))), e - .0035, .034, ust=on, tur=(1, 2, 1, 0)[i % 4])
    for t in (.13, .47, .74):
        v = v1 * t; u1 = g * .86; blok(Y, 'demir', [(m(u1 * .5), .0225, v), (m(u1 * .97), .0225, v)], [(u1 * .5, .0055, .019), (.018, .0055, .030)], f, .003, (4, 1, 1), arka=True, puruz=.0012, oyna=0)
        civi(Y, f(m(np.linspace(.025, u1 * .90, 5)), np.full(5, .029), np.full(5, v)), on, .0085); boru(Y, 'demir', [P(-.002, .012, v - .034), P(-.002, .012, v), P(-.002, .012, v + .034)], .0125, 8)
    t = np.linspace(0, 2 * math.pi, 17)[:-1]; c = f(m(g * .80) + .034 * np.cos(t), 0 * t + .034, v1 * .42 + .034 * np.sin(t) - .02); boru(Y, 'altin', np.vstack([c, c[:2]]), .0060, 6); blok(Y, 'demir', [(m(g * .80), .021, v1 * .42 + .012)], [(.020, .006, .020)], f, .004, (1, 1, 1), arka=True, puruz=0, oyna=0)
    for v in (v1 * .13, v1 * .62): kiris(Y, P(.012, -.026, v), P(g - .012, -.026, v), .060, .022, ust=on, tur=1)
    kiris(Y, P(.03, -.026, v1 * .13 + .03), P(g - .03, -.026, v1 * .62 - .03), .050, .020, ust=on, tur=1); Y.tepe = v1


def KANAT(ad):
    """→ [(kanadın modeli, menteşe x, y, kapalıyken dönüşü°, açılış yönü)]; ad: wall_<tip>_gate_*"""
    tip = ad.split('_')[1]; iki = tip == 'tower2'; tip = 'tower' if iki or tip.startswith('tower') else tip; g, y = KG[tip][0], KY[tip]
    on = [(f'kanat_{tip}_l', -g, -y, 0.0, -1), (f'kanat_{tip}_r', g, -y, 0.0, 1)]; return on + ([(f'kanat_{tip}_l', g, y, 180.0, -1), (f'kanat_{tip}_r', -g, y, 180.0, 1)] if iki else [])


def AD_KUS(ad):
    """Model adı → kuşbakışı resmi: wall_tower_gate_gy5 → b_kule5_kapi_gy"""
    cift = ad.endswith('5'); p = ad.rstrip('5').split('_'); return f"b_{({'tower': 'kule5' if cift else 'kule'}).get(p[1], p[1])}_kapi_{p[-1]}"


def _kapi_kulesi(Y, x, y, R, z, H, faz, bayrak):
    """Kapının köşesindeki ince kule: yuvarlak taş gövde, silme, takım renginde sivri külah"""
    burc(Y, x, y, R, -.10, z, 0, talus(.035, .32), pen=[(270 if y < 0 else 90, z - .42, z - .24, .016)], akis=[(z, .6, .5)]); f = yuvarlak((x, y), R); [sira_blok(Y, f, f.L, v, .040, .014, .06, en=(.09, .14)) for v in (1.02, z)]
    return kulah(Y, (x, y), z + .038, R + .012, H, .045, adim=.050, bayrak=dict(faz=faz, boy=.27, en=.115, direk_boy=.30, yon=(1, -.25)) if bayrak else None)


def wall_stone_gate(Y):
    """Taş sur kapısı: dört ince kuleli, mazgallı, iki yüzü kemerli geçit"""
    g, v1 = KG['stone']; hx, hy, z = .47, .235, 1.74; d = Delik(hx, 0, v1, g, cerceve=.06, isik=None); F = kare(Y, 0, 0, hx, hy, -.10, z, ([d], (), [d], ()), akis=[(z, .6, .5)], sira=(.085, .115), en=(.10, .20)); R = .125
    for i in (0, 2): kemer(Y, F[i], d, kal=.068, derin=.11, dis=.022); kalkancik(Y, F[i], hx, v1 + .165, .078, .020)
    _gecit(Y, F[0], d, 2 * hy); [sira_blok(Y, f, f.L, z, .042, .016, .14, en=(.14, .2)) for f in yuzler(0, 0, hx, hy)]; [mazgal(Y, F[i], 2 * hx - .20, z + .042, .115, .115, .080, .012, .085, .060, u0=.10) for i in (0, 2)]
    for i, (x, y) in enumerate(((-.475, -.200), (.475, -.200), (-.475, .200), (.475, .200))): _kapi_kulesi(Y, x, y, R, 1.90, .46, i * 1.7, i < 2)
    kalaslar(Y, eksen((-hx + .03, -hy + .02, z + .05), (1, 0, 0), (0, 0, 1), (0, 1, 0)), 0, 2 * hx - .06, 0, 2 * hy - .04, 0, .085, .024); on = duz((-hx, -.325), (1, 0), 2 * hx); [mesale(Y, on, u, 1.10, .085) for u in (-.005, 2 * hx + .005)]; ar = duz((hx, .325), (-1, 0), 2 * hx); [mesale(Y, ar, u, 1.10, .085) for u in (-.005, 2 * hx + .005)] if Y.iki else None; Y.tepe = 2.62; Y.govde = z


def wall_wood_gate(Y):
    """Ahşap çit kapısı: dört kalın direk, takım renginde kiremit çatı, çapraz destekler, asılı kalkanlar"""
    g, v1 = KG['wood']; z = 1.60
    for x in (-.415, .415):
        for y in (-.155, .155):
            direk(Y, (x, y, -.1), (x, y, z + .06), .078, .070, 1, 14); [boru(Y, 'halat', np.stack([x + .081 * np.cos(t), y + .081 * np.sin(t), v + t / t[-1] * .06], 1), .009, 6) for v in (.22, 1.22) for t in [np.linspace(0, 6.283 * 4, 60)]]; q = 1 if y > 0 else -1
            kiris(Y, (x * .92, y + q * .062, v1 - .24), (x * .48, y + q * .062, v1 + .05), .052, .040, tur=1)
        for v in (.30, .95, 1.50): kiris(Y, (x, -.20, v), (x, .20, v), .060, .050, tur=1)
        for i in range(4): y = -.105 + .07 * i; direk(Y, (x, y, -.05), (x, y, 1.50), .030, .028, i % 3, 9)
    for y in (-1, 1):
        kiris(Y, (-.56, y * .165, v1 + .075), (.56, y * .165, v1 + .075), .105, .080, tur=1); kiris(Y, (-.60, y * .165, z + .06), (.60, y * .165, z + .06), .070, .090, tur=1); f = duz((-.5 * -y if y > 0 else -.5, y * .205), (-y if y > 0 else 1, 0), 1.0)
        kalkancik(Y, f, .5, v1 + .085, .100, .020); [kalkancik(Y, f, u, v1 + .085, .062, .018) for u in (.24, .76)]
    kirma(Y, 0, 0, .50, .20, z + .10, .36, .10, adim=.052); flama(Y, (-.30, 0, z + .42), boy=.27, en=.115, direk_boy=.28, yon=(1, -.25), faz=.4); flama(Y, (.30, 0, z + .42), boy=.27, en=.115, direk_boy=.28, yon=(1, -.25), faz=2.1)
    on = duz((-.5, -.225), (1, 0), 1.0); [mesale(Y, on, u, 1.02, .085) for u in (.085, .915)]; ar = duz((.5, .225), (-1, 0), 1.0); [mesale(Y, ar, u, 1.02, .085) for u in (.085, .915)] if Y.iki else None; Y.tepe = 2.42; Y.govde = z


def wall_tower_gate(Y, iki=False):
    """Kulenin dibindeki kapı: gövdeden taşan kemerli giriş (iki: arkada da var ve kuleyi boydan boya geçen tünel; komutan gözü için)"""
    g, v1 = KG['tower']
    for s in ((1, -1) if iki else (1,)):
        hx, hy, z, y = .365, .13, 1.33, -s * .455; d = Delik(hx, 0, v1, g, cerceve=.05, isik=None); F = kare(Y, 0, y, hx, hy, -.10, z, ([d], (), (), ()) if s > 0 else ((), (), [d], ()), talus(.028, .30), akis=[(z, .5, .4)], sira=(.075, .105), en=(.09, .17), atla=(1 + s,) if iki else ()); f = F[0 if s > 0 else 2]          # iki: girişin kuleye bakan duvarı yok, tünel oradan sürer
        kemer(Y, f, d, kal=.056, derin=.10, dis=.020); _gecit(Y, f, d, .592 if iki else .27, kapak=not iki); [sira_blok(Y, q, q.L, z, .036, .014, .10, en=(.13, .19)) for q in yuzler(0, y, hx, hy)]; kirma(Y, 0, y, hx + .005, hy + .01, z + .036, .15, .05, adim=.045)
        for x in (-1, 1): direk(Y, (x * .330, y - s * .150, -.05), (x * .330, y - s * .150, z + .02), .030, .027, 1, 10)
        mf = duz((-hx, y - s * .172), (1, 0), 2 * hx) if s > 0 else duz((hx, y - s * .172), (-1, 0), 2 * hx); [mesale(Y, mf, u, .84, .075) for u in (hx - .330, hx + .330)]
    Y.tepe = 1.62; Y.govde = 1.33


def _olcu(ad): return T if ad.startswith('tower') else .46


def cevre_yer(Y, ad):
    """Zemin katmanı: kenarı eriyen ezilmiş toprak, taş döşeme, patika, ot, çakıl. Kuşbakışında ayrı resimdir (komşu binanın üstüne binmez)"""
    g = Y.r; kale_ = ad.startswith('tower'); lv = int(ad[-1]) if kale_ else 2; R = _olcu(ad); y_ = -R; pay = .62 if kale_ else .30
    kutu = lambda x, y: (np.maximum(np.abs(x) - R * .72, 0) ** 2.4 + np.maximum(np.abs(y) - R * .72, 0) ** 2.4) ** (1 / 2.4) - R * .28       # köşesi yuvarlak uzaklık
    yol = (lambda x, y: (np.abs(x + .10 * np.sin(y * 3)) < .30) & (y < y_ + .1)) if kale_ else (lambda x, y: (np.abs(x) < .13) & (y < y_))
    toprak(Y, 0, 0, R + pay, R + pay, 2.5, yol=(-.42, .42, y_ - 1.05, 0) if kale_ else (-.16, .16, y_ - .45, 0)); don = Y.don
    doseme(Y, -R - .6, R + .6, y_ - 1.0, R + .6, lambda x, y: np.where(kutu(x, y) < -.05, 0, np.maximum(np.clip(1 - kutu(x, y) / (.34 if kale_ else .17), 0, 1) ** .7 * (.10 + .17 * lv if kale_ else .6), np.where(yol(x, y), .95 * np.clip((y - y_ + 1.05) / .5, 0, 1), 0))), 'tas' if lv > 1 else 'moloz', (.11, .20) if kale_ else (.075, .135), .020)
    sec = lambda x, y: np.where((kutu(x, y) > .02) & ~yol(x, y), np.exp(-((kutu(x, y) - pay * .80) / (pay * .32)) ** 2) * .55 + .22 * (np.abs(kutu(x, y) - .05) < .05), 0); ot_ser(Y, sec, 210 if kale_ else 60, R + pay + .15, (.06, .135))
    for _ in range(16 if kale_ else 6):
        a, q = g.random() * 6.283, g.uniform(.10, pay); x, y = math.cos(a) * (R * 1.12 + q), math.sin(a) * (R * 1.12 + q)
        if not yol(x, y): kaya(Y, x, y, g.uniform(.025, .075 if kale_ else .05))


def cevre_esya(Y, ad):
    """Dik duran eşya: fıçı, sandık, odun, meşale, mızraklık, kazık. Savunma kulesinde yalnız köşelerde: sur kolları ortadan geçer"""
    g = Y.r
    if ad.startswith(('wall', 'kanat')):
        k = YON.get(ad[-2:]); a = math.radians(k or 0); c, s = math.cos(a), math.sin(a)
        for _ in range(3 if k is not None else 0): u, w = g.uniform(.08, .46), g.choice([-1, 1]) * g.uniform(.17, .24); ot(Y, u * c - w * s, u * s + w * c, 16, g.uniform(.05, .10), .03)
        if k is not None: u, w = g.uniform(.1, .4), g.choice([-1, 1]) * .20; kaya(Y, u * c - w * s, u * s + w * c, g.uniform(.025, .045))
        return
    if ad.startswith('tower'):
        lv = int(ad[-1]); b = 1.44
        fici(Y, -.92, -b - .06); fici(Y, -.71, -b - .10, .085, .22); sandik(Y, .82, -b - .08, .22, .16, .15, 8); sandik(Y, .82, -b - .08, .15, .12, .10, -14, .165); sandik(Y, 1.06, -b - .05, .16, .13, .12, -12); odun(Y, b + .08, .42, 94, 5, .34); fici(Y, b + .10, -.16, .09, .24, yatik=78); fici(Y, b + .08, -.40)
        for x in (-.44, .44): _ayakli_mesale(Y, x, -T - .36)
        if lv >= 2: _mizraklik(Y, b + .10, .98, 90)
        if lv >= 3: _mizraklik(Y, -b - .08, -.55, 90)
        for x, y in ((-1.2, -b + .02), (1.32, -b), (b, -.9), (b + .02, .14), (b, 1.3), (-.55, -b)): ot(Y, x, y, 22, g.uniform(.08, .14), .05)
        return
    R = _olcu(ad); q = R + .10; i = {'def_archer': 0, 'def_fire': 1, 'def_double': 2, 'def_catapult': 3}[ad]
    for sx, sy, d in ((-1, -1, 225), (-1, 1, 135), (1, 1, 45)):
        for e in (-16, 0, 16) if (sx, sy) != (1, 1) else (-10, 12): a = math.radians(d + e); kazik(Y, math.cos(a) * R * 1.30, math.sin(a) * R * 1.30, d + e, L=.32)
    if i in (0, 2): _okluk(Y, q * .82, -q, 0.0, 12); sandik(Y, q * 1.0, -q * .70, .15, .11, .10, 78)
    if i == 1: fici(Y, q * .72, -q, .062, .16); fici(Y, q * .98, -q * .80, .055, .14); fici(Y, q * .52, -q * 1.12, .05, .13)
    if i == 3: [kaya_top(Y, q * .78 + x, -q * .92 + y, z, .056) for x, y, z in ((0, 0, .05), (.11, .01, .05), (.055, .10, .05), (.057, .036, .142))]
    for x, y in ((R * .6, -R - .03), (R + .03, -R * .3), (R + .03, R * .55), (-R * .55, -R - .03)): ot(Y, x, y, 14, g.uniform(.05, .09), .035)


def _ayakli_mesale(Y, x, y, h=.52):
    direk(Y, (x, y, -.05), (x, y, h), .014, .012, 1, 8)
    for a in (.5, 2.6, 4.7): direk(Y, (x + math.cos(a) * .10, y + math.sin(a) * .10, 0), (x, y, h * .42), .008, .008, 1, 6)
    V, F = _donel(np.array([.012, .040, .052, .046, .004]), np.array([-.03, -.012, .030, .032, .004]) + h, 14, (x, y)); Y.ekle('demir', V, F, V); Y.__dict__.setdefault('ates', []).append(np.array([x, y, h + .02]))


def _mizraklik(Y, x, y, don):
    """Mızrak sehpası"""
    a = math.radians(don); d = np.array([math.cos(a), math.sin(a), 0]); q = np.array([-d[1], d[0], 0]); o = np.array([x, y, 0.])
    for s in (-1, 1): direk(Y, o + d * s * .22 - [0, 0, .04], o + d * s * .22 + [0, 0, .42], .014, .013, 1, 8)
    direk(Y, o - d * .24 + [0, 0, .38], o + d * .24 + [0, 0, .38], .011, .011, 1, 7)
    for i in range(4): u = o + d * (-.15 + .10 * i); t = u - q * .02 + [0, 0, .84 + .05 * Y.r.random()]; b = u - q * .11; direk(Y, b, t, .0085, .0075, 2, 7); V, F = _donel(np.array([.008, .017, .012, .001]), np.array([-.01, .02, .05, .10]) + t[2], 8, t[:2]); Y.ekle('kursun', V, F, V)


# ================================================================ köklü bina: sarmaşık, kök, gül, yaşlanmış taş
YESIL = {2: dict(kaplama=.034, yas=.45, cicek=0.0, ucgen=1500), 3: dict(kaplama=.105, yas=.62, cicek=.30, ucgen=4200), 4: dict(kaplama=.205, yas=.82, cicek=.45, ucgen=8600), 5: dict(kaplama=.32, yas=1.0, cicek=.55, ucgen=14500)}          # seviye → cephe payı, yaş, çiçekli uç, sade gövdeye en çok üçgen
TAS_YAS = {4: .65, 5: 1.0}          # derz yosunu ve dipteki nem yalnız köklü kalede


def _izin5(P, N):
    """Sarmaşığın çıkabileceği yer: konsolların altı. Mazgal, saçak ve çatı açık kalır"""
    x, y, z = np.abs(P[:, 0]), P[:, 1], P[:, 2]; B = .955; burc_ = np.hypot(x - B, np.abs(y) - B) < .46; ic = (x < .80) & (np.abs(y - .10) < .80); kapi_ = (y < -1.0) & (x < .62)
    return np.where(burc_ & ~ic, z < np.where(y < 0, 2.55, 2.95), np.where(ic, (z > .9) & (z < 4.70), np.where(kapi_, z < 1.92, z < 1.66)))


# tohum: x, y, z, güç. Ön yüz −Y, haritada görünen yan +X; avludan yükselenler ana kuleye tırmanır
TOHUM5 = [(1.115, .30, .03, 1.35), (1.28, -.98, .03, .95), (1.22, 1.13, .03, 1.0), (-1.10, -1.25, .03, 1.15), (.62, -1.10, .03, .85), (-1.115, .10, .03, 1.2), (-1.0, 1.28, .03, 1.0), (.20, 1.115, .03, 1.2), (.70, .45, 1.5, 1.3), (-.45, -.60, 1.5, 1.15), (-.70, .0, 1.5, 1.1), (.0, .80, 1.5, 1.1)]


def _izin4(P, N):
    """Arkada burç yok, ana kule daha kısa"""
    x, y, z = np.abs(P[:, 0]), P[:, 1], P[:, 2]; burc_ = (np.hypot(x - .955, y + .955) < .46); ic = (x < .80) & (np.abs(y - .10) < .80); kapi_ = (y < -1.0) & (x < .62)
    return np.where(burc_ & ~ic, z < 2.45, np.where(ic, (z > .9) & (z < 3.70), np.where(kapi_, z < 1.92, z < 1.62)))


def _izin3(P, N):
    x, y, z = np.abs(P[:, 0]), P[:, 1], P[:, 2]; burc_ = np.hypot(x - 1.02, y + 1.02) < .36; ic = (x < .88) & (np.abs(y - .18) < .88)
    return np.where(burc_, z < 1.14, np.where(ic, z < 2.55, np.where(y < -.95, z < 1.12, z < .84)))


TOHUM = {5: TOHUM5, 4: [t for t in TOHUM5 if t[:2] != (.0, .80)],
         3: [(1.15, .30, .03, 1.3), (1.26, -.92, .03, 1.0), (1.14, 1.12, .03, 1.0), (-1.16, -1.22, .03, 1.1), (.66, -1.06, .03, .8), (-1.15, .10, .03, 1.1), (.20, 1.14, .03, 1.0), (.79, .40, .95, 1.3), (-.40, -.61, 1.25, 1.1)],
         2: [(1.31, -.62, .03, 1.2), (-1.02, -1.31, .03, 1.1), (1.31, .85, .03, 1.0), (.60, -1.31, .03, .8), (-1.31, .3, .03, .9), (-.2, 1.31, .03, .9), (.82, -.1, .75, 1.1)]}
CIT = lambda P, N: np.maximum(np.abs(P[:, 0]), np.abs(P[:, 1])) > 1.16          # sv2: çevre çiti


def yesil(Y, ad):
    """Bina bittikten sonra: gelişmiş kalenin sarmaşığı ve yaşlanmış taşı"""
    lv = int(ad[-1]) if ad.startswith('tower') else 0
    if lv not in YESIL: return
    Y.yas = TAS_YAS.get(lv, 0.0); izin = {5: _izin5, 4: _izin4, 3: _izin3, 2: lambda P, N: np.where(CIT(P, N), P[:, 2] < .74, P[:, 2] < 1.30)}[lv]
    S.sarmasik(Y, TOHUM[lv], izin=izin, kacin=[(-.44, .44, -2, -.55 if lv == 2 else -.9, -1, 1.24)], tohum=11, malzeme=S.TIRMANIR + (('ahsap0', 'ahsap1', 'ahsap2') if lv == 2 else ()), alan=(lambda P, N: CIT(P, N) | (P[:, 2] < 1.62)) if lv == 2 else None, **YESIL[lv])


# ================================================================ kurucu
BEZ = {'mavi': (.040, .135, .520), 'kirmizi': (.520, .050, .035), 'yesil': (.060, .280, .055), 'sari': (.560, .330, .040)}
YAP = {'tower_1': sv1, 'tower_2': sv2, 'tower_3': sv3, 'tower_4': sv4, 'tower_5': sv5, 'def_archer': def_archer, 'def_fire': def_fire, 'def_double': def_double, 'def_catapult': def_catapult, 'wall_stone_post': wall_stone_post, 'wall_stone_burc': wall_stone_burc, 'wall_stone_ara': wall_stone_ara, 'wall_wood_post': wall_wood_post,
       **{f'wall_{m}_{y}': (lambda Y, f=f, y=y: f(Y, y)) for m, f in (('stone', wall_stone_arm), ('wood', wall_wood_arm)) for y in YON},
       **{f'wall_{m}_gate_{y}': f for m, f in (('stone', wall_stone_gate), ('wood', wall_wood_gate), ('tower', wall_tower_gate), ('tower2', lambda Y: wall_tower_gate(Y, True))) for y in ('gx', 'gy')},
       **{f'kanat_{t}_{y}': (lambda Y, t=t, y=y: kanat(Y, t, y == 'l')) for t in KG for y in 'lr'}}
KAPI_DON = {'_gx': 180.0, '_gy': 90.0}
DORT = ('tas', 'tas2', 'moloz')


def kur(ad, kol, takim='mavi', hasar=0, kay=(0, 0, 0), don=0.0, tohum=3, cevreli=True, zemin=True, govde=True):
    Y = Yapi(ad, tohum + sum(map(ord, ad)), np.array(BEZ[takim])); Y.kay = np.array(kay, float); Y.don = don; Y.cati = f'cati_{takim}'; Y.iki = Q.SADE          # komutan gözü: kapının iki yüzü de donanır
    if govde: YAP[ad](Y)
    if cevreli and govde: cevre_esya(Y, ad)
    if govde and not hasar: yesil(Y, ad)
    if zemin and not ad.startswith('wall'): cevre_yer(Y, ad)
    Y.nesne = Y.bitir(kol); return Y
