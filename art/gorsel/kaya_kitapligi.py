"""Kaya kitaplığı (kayalar, yuzey, _kayalik) ile ondan yapılan kurt ini ve kurt bölgesi: oyuk kaya, kafatası totemi, kapan, iskelet, kuru ağaç, çiğnenmiş toprak.
Kaya ve kemik hacimden yüzeye çevrilir (openvdb); ölçü oyun metresi (asker 1,0 m). Ön yüz −Y.
Kurt hayvanı ayrı dosyadadır (kurt.py); bu ikisi aynı adı paylaşınca harita çizimi kırılmıştı (add3ef8)."""
import math
import numpy as np
import openvdb
import malzeme as M
import orgu as Q
import cevre as CV
from orgu import direk, boru, kaya, ot, toprak, eksen, blok, _bez, _donel, _oz
from alan import gurultu

ss = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))


# ---------------------------------------------------------------- malzemeler
def _kayalik(ad='KI_kayalik', esik=0.0, yk=.95, yr=((.050, .090, .016), (.150, .220, .050))):
    """İnin kayası: haritadaki dağların grisi, katman çizgisi, yağmur izi, üstünde yosun"""
    b = M.Dugum(ad); on, iki, leke, z, yan, _ = _oz(b); r = (.40, .385, .36); c, yz = M._tas_yuzu(b, r, .5)
    kat = b.gurultu(b.yer((1.1, 1.1, 9.0)), 1.0, 7, .62, .4); c = b.renk(b.carp(b.ara(kat, .52, .66), .55), c, (.215, .195, .165)); c = b.renk(b.carp(b.ara(kat, .30, .42, 1, 0), .35), c, (.56, .53, .47))
    ak = b.gurultu(b.yer((6, 6, .5)), 1.0, 6, .62); c = b.renk(b.carp(b.ara(ak, .50, .72), .50), c, (.110, .105, .095)); c = b.renk(b.carp(iki, .85), c, (.012, .011, .010)); dip = b.ara(b.topla(z, b.carp(b.cikar(b.gurultu(b.yer(), 1.6, 6, .65), .5), .7)), .02, .60, 1, 0); c = b.renk(b.carp(dip, .55), c, (.135, .110, .060))
    c = b.renk(b.carp(yan, b.ara(b.gurultu(b.yer(), 3.2, 6, .66), .20, .52), .97), c, (.011, .010, .009)); 
    nz = b.xyz(b.n('ShaderNodeNewGeometry').outputs['Normal'])[2]; yo = b.carp(b.ara(b.topla(b.carp(b.ara(nz, .30, .92), .62), b.carp(b.cikar(b.gurultu(b.yer(), 1.5, 6, .60), .5), 1.1)), .44 + esik, .60 + esik), b.ara(b.gurultu(b.yer(), 30, 5, .7), .22, .46)); c = b.renk(b.carp(yo, yk), c, b.renk(b.gurultu(b.yer(), 60, 5, .7), *yr)); pr = b.sayi(yo, .85, .97)
    M._bitir(b, c, 0.0, pr, b.kabart(b.topla(yz, b.carp(kat, .6)), .018, .95), {**M.VARSAYILAN, 'kir': .2, 'asinma': 0, 'islak': 0}, r, .95); return b.m


def _camur():
    b = M.Dugum('KI_camur'); n = b.gurultu(b.yer(), 20, 5, .7); b.bsdf('Base Color', b.renk(n, (.030, .020, .011), (.085, .058, .032))); b.bsdf('Roughness', .7); return b.m


def _pas():
    b = M.Dugum('KI_pas'); n = b.gurultu(b.yer(), 14, 7, .7); c = b.renk(b.ara(n, .40, .62), (.30, .29, .28), (.24, .085, .028)); b.bsdf('Base Color', c); b.bsdf('Metallic', .55); b.bsdf('Roughness', .5); return b.m


def _kemik():
    b = M.Dugum('KI_kemik'); on, iki, leke, z, yan, _ = _oz(b); n = b.gurultu(b.yer(), 9, 7, .68); i = b.gurultu(b.yer(), 60, 5, .7); c = b.renk(on, (.62, .55, .41), (.86, .80, .66)); c = b.renk(b.carp(b.ara(n, .48, .74), .65), c, (.30, .215, .115)); c = b.renk(b.carp(leke, .85), c, (.085, .055, .030)); c = b.acik(c, b.sayi(i, .82, 1.12))
    M._bitir(b, c, 0.0, .62, b.kabart(b.topla(n, b.carp(i, .3)), .004, .8), {**M.VARSAYILAN, 'kir': .2, 'asinma': 0, 'islak': 0}, (.7, .6, .5), .6); return b.m


def _kurk():
    b = M.Dugum('KI_kurk'); on, iki, leke, z, yan, _ = _oz(b); c = b.renk(on, (.060, .052, .046), (.265, .235, .200)); c = b.acik(c, b.sayi(leke, .55, 1.25)); b.bsdf('Base Color', c); b.bsdf('Roughness', .85); return b.m


def _goz():
    b = M.Dugum('KI_kurtgoz'); b.nt.nodes.remove(b.bs); e = b.n('ShaderNodeEmission'); e.inputs[0].default_value = (1, .33, .02, 1); e.inputs[1].default_value = 5.5; b.nt.links.new(e.outputs[0], b.cik.inputs['Surface']); return b.m


Q.MAL.update(kayalik=_kayalik, kemik=_kemik, kurk=_kurk, camur=_camur, pas=_pas, kurtgoz=_goz)


# ---------------------------------------------------------------- hacim araçları
def _eli(P, c, r, don=None):
    q = P - np.array(c, np.float32)
    if don is not None: q = q @ np.array(don, np.float32)
    r = np.array(r, np.float32); k0 = np.linalg.norm(q / r, axis=-1); k1 = np.linalg.norm(q / (r * r), axis=-1); return k0 * (k0 - 1) / np.maximum(k1, 1e-6)


def _kut(P, c, h, don, y):
    q = np.abs((P - np.array(c, np.float32)) @ np.array(don, np.float32)) - np.array(h, np.float32) + y; return np.linalg.norm(np.maximum(q, 0), axis=-1) + np.minimum(q.max(-1), 0) - y


def _kap(P, a, b, r0, r1):
    a, b = np.array(a, np.float32), np.array(b, np.float32); d = b - a; t = np.clip(((P - a) @ d) / (d @ d), 0, 1); return np.linalg.norm(P - a - t[..., None] * d, axis=-1) - (r0 + (r1 - r0) * t)


_min = lambda a, b, k: (lambda h: b + (a - b) * h - k * h * (1 - h))(np.clip(.5 + .5 * (b - a) / k, 0, 1))
_max = lambda a, b, k: -_min(-a, -b, k)
_rz = lambda a: (lambda c, s: np.array([[c, -s, 0], [s, c, 0], [0, 0, 1.]]))(math.cos(math.radians(a)), math.sin(math.radians(a)))
_ry = lambda a: (lambda c, s: np.array([[c, 0, s], [0, 1, 0], [-s, 0, c]]))(math.cos(math.radians(a)), math.sin(math.radians(a)))
_rx = lambda a: (lambda c, s: np.array([[1, 0, 0], [0, c, -s], [0, s, c]]))(math.cos(math.radians(a)), math.sin(math.radians(a)))


def yuzey(sdf, a, b, adim):
    """sdf(P) → (köşe, dörtgen); a, b kutunun iki ucu"""
    a, b = np.array(a, np.float32), np.array(b, np.float32); n = np.ceil((b - a) / adim).astype(int) + 1; D = np.empty(tuple(n), np.float32); y, z = np.meshgrid(a[1] + np.arange(n[1]) * adim, a[2] + np.arange(n[2]) * adim, indexing='ij')
    for i in range(0, n[0], 24):
        x = a[0] + np.arange(i, min(n[0], i + 24)) * adim; P = np.empty((len(x), n[1], n[2], 3), np.float32); P[..., 0] = x[:, None, None]; P[..., 1] = y; P[..., 2] = z; D[i:i + len(x)] = sdf(P)
    G = openvdb.FloatGrid(1.0); G.copyFromArray(np.clip(D / adim, -3, 3).astype(np.float32)); V, F = G.convertToQuads(0.0); return V * adim + a, F[:, ::-1].astype(np.int64)


# ---------------------------------------------------------------- kaya
def kayalar(L, k=.05, tohum=1, kat=.045, pur=.050, oyuk=None):
    """L: [(merkez, yarı boy, dönüş dizeyi)] köşeli bloklar → katmanlı, çatlaklı tek kaya"""
    def f(P):
        x, y, z = P[..., 0], P[..., 1], P[..., 2]; e = .10 * gurultu(x, y, z, 1.7, tohum, 2); S = P + np.stack([e, -e, e * .5], -1); d = None
        for c, h, D in L: q = _kut(S, c, h, D, min(h) * .30); d = q if d is None else _min(d, q, k)
        t = z + .22 * x - .10 * y + .05 * gurultu(x, y, z, 1.3, tohum + 5, 2); s = t / .165; u = s - np.floor(s); d = d + kat * (ss(.0, .16, u) * ss(1.0, .72, u) * -1 + .5) * ss(-.2, .5, gurultu(x, y, z, .9, tohum + 9, 2) + .3)          # katman basamakları
        r = 1 - np.abs(gurultu(x, y, z, 3.1, tohum + 2, 3)); d = d + pur * (.55 - r) * .9 - .030 * gurultu(x, y, z, 7.0, tohum + 3, 2) + .055 * ss(.90, .99, 1 - np.abs(gurultu(x, y, z * .6, 1.5, tohum + 4, 2)))          # sırt ve çatlak
        return d if oyuk is None else _max(d, -oyuk(P), .05)
    return f


def _ata(Y, V, F, mat='kayalik', ic=None, on=.5):
    Y.ekle(mat, V, F, V, on, 0.0 if ic is None else ic(V), 0.0)


BLOK = [((0, .30, .50), (.98, .82, .60), _rz(8) @ _rx(-8)), ((-.98, .02, .34), (.52, .60, .52), _rz(24) @ _ry(10)), ((1.00, .08, .36), (.54, .64, .56), _rz(-20) @ _ry(-9)), ((-.42, .52, 1.10), (.56, .50, .46), _rz(-14) @ _ry(12)), ((.44, .62, 1.22), (.52, .46, .52), _rz(22) @ _ry(-10) @ _rx(-6)),
        ((.02, -.56, 1.04), (.86, .52, .17), _rx(9) @ _ry(-5) @ _rz(4)), ((-.68, -.70, .42), (.27, .34, .50), _rz(16) @ _ry(-7)), ((.72, -.66, .44), (.28, .36, .52), _rz(-14) @ _ry(8)), ((-1.34, -.42, .15), (.28, .24, .24), _rz(40) @ _ry(20)), ((1.38, -.36, .17), (.30, .24, .26), _rz(-30)), ((.0, 1.12, .42), (.72, .42, .50), _rz(-6) @ _rx(10)), ((.30, .10, 1.42), (.30, .28, .22), _rz(30) @ _ry(14))]


def _oyuk(P):
    """Mağara: öne doğru genişleyen kemerli koridor"""
    y = P[..., 1]; g = .36 + .10 * ss(-.4, -1.2, y); h = .66 + .12 * ss(-.4, -1.2, y); q = np.stack([P[..., 0] / g, (P[..., 2] - .08) / h], -1); return np.maximum((np.linalg.norm(q, axis=-1) - 1) * .40 + .035 * gurultu(P[..., 0], y, P[..., 2], 4.0, 21, 2), y - .55)


def in_kaya(Y, yikik=False):
    if not yikik: L, oy = BLOK, _oyuk
    else: L, oy = [((0, .42, .42), (1.0, .72, .46), _rz(8) @ _rx(-14)), ((-.98, .06, .30), (.52, .58, .44), _rz(24) @ _ry(18)), ((1.00, .12, .32), (.54, .60, .48), _rz(-20) @ _ry(-20)), ((-.36, .62, .84), (.52, .46, .34), _rz(-14) @ _ry(24)), ((.50, .56, .80), (.48, .44, .32), _rz(28) @ _ry(-22)), ((-.24, -.60, .42), (.74, .46, .15), _rx(38) @ _ry(16)), ((.60, -.52, .30), (.34, .36, .34), _rz(-24) @ _ry(24)), ((-.80, -.66, .24), (.30, .30, .26), _rz(30)), ((.0, 1.12, .34), (.72, .42, .40), _rz(-6))], None
    V, F = yuzey(kayalar(L, .055, 3, oyuk=oy), (-2.0, -1.55, -.12), (2.0, 1.85, 2.05), .0175); _ata(Y, V, F, ic=None if yikik else lambda V: ss(.10, .75, V[:, 1] + 1.25) * ss(.05, -.04, _oyuk(V) - .02))


def taslar(Y, L, tohum=5):
    """Dağınık kaya parçaları: her biri ayrı yontulmuş"""
    for i, (x, y, s) in enumerate(L):
        g = np.random.default_rng(tohum * 97 + i); h = s * np.array([1, .8 + .2 * g.random(), .62 + .25 * g.random()]); D = _rz(g.random() * 360) @ _ry(g.normal() * 16) @ _rx(g.normal() * 14); V, F = yuzey(kayalar([((0, 0, 0), h * .92, D), ((s * .3, s * .1, s * .15), h * .62, D @ _rz(40))], s * .2, tohum + i * 3, .10 * s, .16 * s), [-1.7 * s] * 3, [1.7 * s] * 3, max(.008, s * .062)); _ata(Y, V + [x, y, s * .30], F, on=.3 + .4 * g.random())


# ---------------------------------------------------------------- kemik
_kemikler = {}


def kafatasi(Y, f, s=1.0, boynuz=0, tohum=0):
    """Kurt kafatası; f(u, w, v): u yana, w burnun yönü, v yukarı. boynuz=1: geyik boynuzu"""
    if 'kafa' not in _kemikler:
        def sdf(P):
            d = _eli(P, (0, -.012, .030), (.044, .054, .040)); d = _min(d, _kap(P, (0, .030, .022), (0, .118, .006), .030, .017), .018); d = _min(d, _kap(P, (0, .02, .008), (0, .10, -.004), .024, .014), .012)
            for x in (-1, 1): d = _min(d, _kap(P, (x * .040, -.018, .014), (x * .050, .022, .004), .008, .008), .006); d = _min(d, _kap(P, (x * .050, .022, .004), (x * .026, .056, .010), .008, .007), .006); d = _min(d, _kap(P, (x * .030, .022, .044), (x * .040, .010, .036), .007, .006), .006); d = _max(d, -_eli(P, (x * .032, .030, .030), (.0165, .018, .016)), .004); d = _max(d, -_eli(P, (x * .0065, .124, .014), (.0055, .013, .007)), .003)
            d = _min(d, _kap(P, (0, -.045, .062), (0, .0, .068), .006, .004), .010); return d + .0012 * gurultu(P[..., 0], P[..., 1], P[..., 2], 60, 4, 2)
        _kemikler['kafa'] = yuzey(sdf, (-.075, -.085, -.03), (.075, .150, .09), .0032)
    V, F = _kemikler['kafa']; W = f(V[:, 0] * s, V[:, 1] * s, V[:, 2] * s); go = np.clip(1.2 - np.minimum(np.linalg.norm(V - [.032, .030, .030], axis=1), np.linalg.norm(V - [-.032, .030, .030], axis=1)) / .020, 0, 1); Y.ekle('kemik', W, F, V + tohum, .4 + .3 * ((tohum * 7) % 1), .5, go)
    for x in (-1, 1):
        a, b = f(np.array(x * .011 * s), np.array(.108 * s), np.array(-.004 * s)), f(np.array(x * .012 * s), np.array(.112 * s), np.array(-.034 * s)); direk2(Y, a, b, .0042 * s, .0008 * s)
        for i in range(4): a, b = f(np.array(x * (.015 + .0035 * i) * s), np.array((.094 - .014 * i) * s), np.array(-.006 * s)), f(np.array(x * (.015 + .0035 * i) * s), np.array((.094 - .014 * i) * s), np.array(-.019 * s)); direk2(Y, a, b, .0036 * s, .0012 * s)
        if boynuz:
            g = lambda *p: f(np.array(p[0] * s), np.array(p[1] * s), np.array(p[2] * s)); an = [g(x * .022, -.02, .060), g(x * .060, -.045, .115), g(x * .105, -.050, .170), g(x * .118, -.030, .240), g(x * .100, .0, .300)]; boru(Y, 'kemik', an, np.array([.0085, .0078, .0066, .0050, .0014]) * s, 8)
            for i, (dx, dy, dz) in ((1, (.030, .050, .045)), (2, (.045, .045, .050)), (3, (.045, .020, .045))): p = an[i]; q = p + (g(x * dx, dy, dz) - g(0, 0, 0)); boru(Y, 'kemik', [p, (p + q) / 2 + [0, 0, .004], q], np.array([.0058, .0042, .0010]) * s, 7)


def direk2(Y, a, b, r0, r1): boru(Y, 'kemik', [a, (np.asarray(a) + np.asarray(b)) / 2, b], np.array([r0, (r0 + r1) / 2, r1]), 6)


def uzun_kemik(Y, x, y, a, L=.16, r=.0085, z=None):
    d = np.array([math.cos(a), math.sin(a), 0]); c = np.array([x, y, r * 1.4 if z is None else z]); n = np.array([-d[1], d[0], 0]); boru(Y, 'kemik', [c - d * L / 2, c - d * L / 4, c + d * L / 4, c + d * L / 2], np.array([1.15, .82, .82, 1.15]) * r, 9)
    for s in (-1, 1):
        for q in (-1, 1): V, F = _donel(r * np.array([.02, .8, 1.15, .8, .02]), r * np.array([-1.15, -.75, 0, .75, 1.15]), 9, (0, 0)); V = V + c + d * s * L / 2 + n * q * r * .75; Y.ekle('kemik', V, F, V, .55, .5, .1)


def kaburga(Y, x, y, a, s=1.0, n=7):
    """Yan yatmış gövde iskeleti: omurga ve kavisli kaburgalar"""
    f = eksen((x, y, 0), (math.cos(a), math.sin(a), 0), (-math.sin(a), math.cos(a), 0), (0, 0, 1)); T = np.linspace(-1, 1, 15); P = np.stack([f(np.array(t * .27 * s), np.array(.02 * s * t * t), np.array((.150 - .055 * t * t) * s)) for t in T]); boru(Y, 'kemik', P, .0085 * s, 7)
    for p in P: V, F = _donel(np.array([.001, .015, .017, .015, .001]) * s, np.array([-.010, -.008, 0, .010, .024]) * s, 8, (0, 0)); Y.ekle('kemik', V + p, F, V + p, .6, .5, .12)
    for i in range(n):
        t = -.72 + 1.35 * i / (n - 1); R = (.108 - .035 * t * t) * s; c0 = f(np.array(t * .27 * s), np.array(.02 * s * t * t), np.array((.150 - .055 * t * t) * s)); q = np.linspace(0, 1, 9)
        for yn in (-1, 1):
            if Y.r.random() < .10: continue
            son = 1.0 if Y.r.random() > .25 else .62; w = q * son * 2.55; Pk = np.stack([c0 + (f(np.array(.030 * s * k), np.array(yn * math.sin(v) * R * 1.05), np.array(-(1 - math.cos(v)) * R * .80)) - f(np.array(0.), np.array(0.), np.array(0.))) for v, k in zip(w, q)]); Pk[:, 2] = np.maximum(Pk[:, 2], .006); boru(Y, 'kemik', Pk, np.linspace(.0070, .0040, 9) * s, 6)


def tutam(Y, p, n=70, L=.075, R=.03, asagi=1.0):
    """Kürk tutamı: aşağı sarkan ince kıllar"""
    g = Y.r; a = g.random(n) * 6.283; q = R * np.sqrt(g.random(n)); C = np.asarray(p) + np.stack([np.cos(a) * q, np.sin(a) * q, g.normal(size=n) * R * .5], 1); d = np.stack([np.cos(a) * .45, np.sin(a) * .45, np.full(n, -asagi)], 1); d /= np.linalg.norm(d, axis=1, keepdims=True); l = (L * (.6 + .7 * g.random(n)))[:, None]; s = np.stack([-np.sin(a), np.cos(a), 0 * a], 1) * .0042; V = np.stack([C - s, C + s, C + d * l + s * .15, C + d * l - s * .15], 1); Y.ekle('kurk', V.reshape(-1, 3), np.arange(n * 4).reshape(-1, 4), V.reshape(-1, 3), np.repeat(g.random(n), 4), .5, np.tile([1, 1, .2, .2], n))


def bez_serit(Y, p, yon, boy=.18, en=.030, renk=(.30, .030, .022)):
    n, m = 9, 4; t = np.linspace(0, 1, n); g = Y.r; d = np.array([math.cos(yon), math.sin(yon), 0]); e = np.array([-d[1], d[0], 0]); fz = g.random() * 6; V = np.stack([np.asarray(p) + d * (.35 * boy * k ** 1.4 + .012 * math.sin(k * 7 + fz)) + np.array([0, 0, -boy * k * .92]) + e * ((j / (m - 1) - .5) * en * (1 - .35 * k) + .010 * math.sin(k * 5 + fz)) for k in t for j in range(m)]); i, j = np.meshgrid(np.arange(n - 1), np.arange(m - 1), indexing='ij'); F = np.stack([i * m + j, i * m + j + 1, (i + 1) * m + j + 1, (i + 1) * m + j], -1).reshape(-1, 4); _bez(Y, V, V[:, [0, 2]], np.repeat(np.array([[*renk]]) * (1 - .5 * t[:, None]), m, 0), F)


def totem(Y, x, y, don=0.0, h=.95, boynuz=1, s=1.45):
    """Kurt sınırı: eğri direk, boynuzlu kafatası, kürk yaka, kırmızı bez, sallanan kemikler"""
    a = math.radians(don); f = eksen((x, y, 0), (math.cos(a), math.sin(a), 0), (math.sin(a), -math.cos(a), 0), (0, 0, 1)); p = lambda u, w, v: f(np.array(u), np.array(w), np.array(v)); direk(Y, p(0, 0, -.06), p(.012, -.012, h), .026, .019, 1, 11, sivri=.05, egri=.012); direk(Y, p(-.17, .006, h * .80), p(.17, .010, h * .83), .011, .009, 2, 8, egri=.006)
    for z in (h * .795, h * .81, h * .825, h * .60): boru(Y, 'halat', [p(math.cos(t) * .026, math.sin(t) * .026, z + .004 * math.sin(3 * t)) for t in np.linspace(0, 6.283, 13)], .0035, 5)
    ka = eksen(p(0, .036, h * .86), f(np.array(1.), np.array(0.), np.array(0.)) - f(np.array(0.), np.array(0.), np.array(0.)), (lambda q: q / np.linalg.norm(q))(p(0, .86, -.50) - p(0, 0, 0)), (lambda q: q / np.linalg.norm(q))(p(0, .50, .86) - p(0, 0, 0))); kafatasi(Y, ka, s, boynuz, x + y); tutam(Y, p(0, .0, h * .80), 150, .12, .040)
    for u in (-.15, .15): bez_serit(Y, p(u, .012, h * .81), a - math.pi / 2 + u, .20 + .06 * Y.r.random(), .036)
    for u, L_ in ((-.10, .10), (.09, .13), (.12, .08)): q = p(u, .012, h * .81); boru(Y, 'halat', [q, q - [0, 0, L_]], .0018, 4); boru(Y, 'kemik', [q - [0, 0, L_], q - [.006, 0, L_ + .035], q - [0, 0, L_ + .075]], np.array([.0065, .0045, .0062]), 7)
    [kaya(Y, x + math.cos(t) * .075, y + math.sin(t) * .075, .045) for t in (.3, 1.5, 2.7, 3.9, 5.1)]


def kuru_agac(Y, x, y, h=1.0, tohum=1, z=0.0, r=.05):
    """Yapraksız, eğri büğrü ağaç"""
    g = np.random.default_rng(tohum)
    def dal(p, d, L, r, k):
        n = 5; P = [p]
        for _ in range(n): d = d + g.normal(size=3) * (.20 if k < 3 else .10) + [0, 0, .05 if k < 3 else .12]; d = d / np.linalg.norm(d); P.append(P[-1] + d * L / n)
        R = np.linspace(r, r * (.52 if k else .10), n + 1); boru(Y, 'ahsap1', P, R, 9 if k > 1 else 6)
        if k:
            for i in range(3 if k > 1 else 2): j = int(g.integers(2, n + 1)); e = d * .5 + g.normal(size=3) * .75; e[2] = abs(e[2]) * .8 + .15; dal(P[j], e / np.linalg.norm(e), L * (.45 + .25 * g.random()), R[j] * .66, k - 1)
    dal(np.array([x, y, z - .05]), np.array([g.normal() * .15, g.normal() * .15, 1.0]), h * .62, r, 3)
    for a in np.arange(5) * 1.257 + g.random(): boru(Y, 'ahsap1', [(x, y, z + .06), (x + math.cos(a) * r * 1.7, y + math.sin(a) * r * 1.7, z + .02), (x + math.cos(a + .3) * r * 3.4, y + math.sin(a + .3) * r * 3.4, z - .02)], np.array([r * .7, r * .45, r * .12]), 6)


def pati(Y, x, y, a, s=.055, z=.018):
    """Çamurda pençe izi: koyu çöküntü"""
    f = eksen((x, y, z), (math.cos(a), math.sin(a), 0), (-math.sin(a), math.cos(a), 0), (0, 0, 1))
    for u, w, r in ((0, 0, .50), (.62, -.42, .22), (.82, -.14, .23), (.82, .16, .23), (.62, .44, .22)): V, F = _donel(np.array([1, .6, .02]) * r * s, np.array([0, .002, .003]), 9, (0, 0)); V = f(V[:, 0] + u * s, V[:, 1] + w * s, V[:, 2]); Y.ekle('camur', V, F, V)


def izler(Y, x0, y0, a, n=6, adim=.17):
    for i in range(n): pati(Y, x0 + math.cos(a) * adim * i - math.sin(a) * .045 * (-1) ** i, y0 + math.sin(a) * adim * i + math.cos(a) * .045 * (-1) ** i, a + Y.r.normal() * .12)


# ---------------------------------------------------------------- parçalar
def _in_cevre(Y, yikik):
    g = Y.r; toprak(Y, 0, -.55, 1.95, 1.55, 2.0, n=80); [kaya(Y, math.cos(a) * q, -.4 + math.sin(a) * q * .8, g.uniform(.012, .035)) for a, q in zip(g.random(26) * 6.28, g.uniform(1.0, 1.9, 26))]; [ot(Y, math.cos(a) * q, -.2 + math.sin(a) * q * .92, int(g.integers(12, 24)), g.uniform(.06, .15), .04) for a, q in zip(g.random(46) * 6.28, g.uniform(1.45, 1.95, 46))]
    for x, a in ((.05, -1.45), (.55, -1.0), (-.6, -2.1)): izler(Y, x, -1.05, a, 5)


def k_in(Y, yer=False):
    if yer: _in_cevre(Y, False); return
    in_kaya(Y); taslar(Y, [(-1.52, -.78, .17), (1.50, -.82, .15), (1.62, .10, .20), (-1.60, .22, .18), (-.98, -1.16, .10), (1.06, -1.20, .09), (.30, 1.62, .20)])
    x_, y_ = np.meshgrid(np.linspace(-.52, .52, 22), np.linspace(-1.02, .6, 30), indexing='ij'); V = np.stack([x_.ravel(), y_.ravel(), .022 + .02 * gurultu(x_.ravel(), y_.ravel(), 0 * x_.ravel(), 4, 3, 3)], 1); i, j = np.meshgrid(np.arange(21), np.arange(29), indexing='ij'); Y.ekle('camur', V, np.stack([i * 30 + j, (i + 1) * 30 + j, (i + 1) * 30 + j + 1, i * 30 + j + 1], -1).reshape(-1, 4), V)
    for x, y, z in ((-.13, -.74, .33), (.17, -.66, .24)): [Y.ekle('kurtgoz', V_ + [x + d, y, z], F_, V_) for d in (-.036, .036) for V_, F_ in [_donel(np.array([.001, .014, .018, .014, .001]), np.array([-.011, -.008, 0, .008, .011]), 9, (0, 0))]]
    totem(Y, -.86, -1.22, -10); totem(Y, .98, -1.10, 14, .84); kuru_agac(Y, -.50, .62, 1.05, 4, 1.42, .050); kuru_agac(Y, 1.02, .55, .70, 9, .82, .034)
    kaburga(Y, .40, -1.42, .35, .95); kafatasi(Y, eksen((-.28, -1.34, .03), (math.cos(.5), math.sin(.5), 0), (math.sin(.5), -math.cos(.5), 0), (0, 0, 1)), 1.35, 0, .3); [uzun_kemik(Y, x, y, a, L) for x, y, a, L in ((-.10, -1.18, .4, .17), (-.46, -1.12, 1.9, .14), (.12, -1.52, 2.6, .15), (.72, -1.18, .9, .13), (-.62, -1.52, -.5, .16))]
    direk(Y, (.62, -1.60, .035), (1.12, -1.36, .045), .040, .034, 1, 11); [ot(Y, x, y, 22, .12, .05, z) for x, y, z in ((-.5, .40, 1.50), (.35, .75, 1.72), (-.05, .55, 1.45), (.95, .30, .90), (-1.0, .15, .82), (.15, -.45, 1.22), (-.35, -.42, 1.20))]; [CV.yaprakli(Y, x, y, .14, .14, 420, z=z) for x, y, z in ((-1.18, .52, .62), (1.30, .50, .60), (.10, 1.30, .86))]


def k_in_yikik(Y, yer=False):
    if yer: _in_cevre(Y, True); return
    in_kaya(Y, True); taslar(Y, [(-.42, -.98, .24), (.10, -1.12, .20), (.52, -.98, .17), (-.05, -.86, .22), (-.80, -1.12, .13), (.86, -1.22, .12), (.28, -1.42, .10), (-.42, -1.42, .09), (-1.52, -.70, .15), (1.55, -.50, .16)], 8)
    direk(Y, (-.98, -1.36, .03), (-.22, -1.62, .05), .026, .020, 1, 11); kafatasi(Y, eksen((-.10, -1.66, .03), (1, .2, 0), (.2, -1, 0), (0, 0, 1)), 1.45, 1, .3); [uzun_kemik(Y, x, y, a, L) for x, y, a, L in ((.42, -1.60, .4, .17), (.70, -1.45, 1.9, .14), (-.62, -1.18, 2.6, .15))]; direk(Y, (.25, .30, .95), (.86, -.42, .62), .050, .026, 1, 11)
    Y.yanik.append(((0, -.9, .3), 1.1, .95)); [ot(Y, x, y, 18, .11, .05) for x, y in ((-1.3, -1.2), (1.35, -1.1))]


def k_totem(Y): totem(Y, 0, 0, 0, 1.0); [ot(Y, math.cos(a) * .13, math.sin(a) * .13, 16, .09, .03) for a in (.2, 2.2, 4.0)]; uzun_kemik(Y, .16, -.12, .6, .13)
def k_kemik(Y): kafatasi(Y, eksen((-.05, -.02, .03), (.8, .6, 0), (.6, -.8, 0), (0, 0, 1)), 1.35, 1, .6); [uzun_kemik(Y, x, y, a, L) for x, y, a, L in ((.17, .10, .3, .17), (.10, -.16, 1.8, .14), (-.22, .12, 2.5, .15), (-.18, -.17, .2, .12), (.26, -.05, 1.1, .11))]; ot(Y, .02, .20, 16, .09, .04)
def k_les(Y): kaburga(Y, 0, .02, .35, 1.25); kafatasi(Y, eksen((.42, .16, .03), (-.3, .95, 0), (.95, .3, 0), (0, 0, 1)), 1.4, 1, .2); [uzun_kemik(Y, x, y, a, L) for x, y, a, L in ((-.30, -.20, .9, .18), (-.12, -.26, 2.2, .15), (.16, -.20, .2, .16), (-.36, .10, 1.7, .14))]; [ot(Y, x, y, 16, .09, .04) for x, y in ((-.1, .22), (.24, .26))]
def k_kaya(Y): taslar(Y, [(-.08, .06, .26), (.22, -.06, .17), (-.20, -.20, .11), (.05, -.26, .07)], 12); [ot(Y, x, y, 20, .12, .04) for x, y in ((-.32, -.06), (.36, .08), (.18, -.26))]
def k_kaya2(Y): taslar(Y, [(0, .05, .20), (-.24, -.08, .14), (.24, .02, .10)], 31); CV.yaprakli(Y, .16, .18, .12, .15, 380); ot(Y, -.05, -.18, 18, .10, .04)
def k_agac(Y): kuru_agac(Y, 0, 0, 1.55, 21, 0, .062); kaya(Y, .14, -.10, .06); [ot(Y, x, y, 18, .11, .04) for x, y in ((-.12, -.08), (.05, .14))]
def k_kazik(Y):
    """Kırık mızrak, kalkan ve parçalanmış zırh: ine gelip dönmeyenler"""
    direk(Y, (.10, .04, -.04), (.02, .10, .52), .009, .008, 2, 7); direk(Y, (-.30, -.12, .012), (.02, -.22, .012), .009, .008, 2, 7); import kale; kale.kalkancik(Y, eksen((-.06, -.02, .015), (.9, .4, 0), (.05, -.1, .99), (-.4, .9, .1)), 0, .10, .12, 0); kafatasi(Y, eksen((.26, -.10, .025), (.5, .8, 0), (.8, -.5, 0), (0, 0, 1)), 1.2, 0, .9); uzun_kemik(Y, .20, .16, .7, .15); bez_serit(Y, (.03, .09, .48), -1.2, .20, .05, (.10, .10, .11)); ot(Y, -.18, .14, 16, .09, .04)


def k_kapan(Y, kapali=False):
    """Demir çeneli kurt kapanı: yay kolları, dişler, zincir ve kazık"""
    r = .215; n = 15; toprak(Y, -.10, 0, .52, .40, 1.2, n=40); [kaya(Y, math.cos(q) * .34, math.sin(q) * .28, .022) for q in (.4, 1.9, 3.0, 4.4, 5.6)]
    for yn in (-1, 1):
        t = np.linspace(.12, math.pi - .12, 25); ac = math.radians(8 if not kapali else 82); P = np.stack([np.cos(t) * r, yn * np.sin(t) * r * math.cos(ac) + yn * .006, .020 + np.sin(t) * r * math.sin(ac)], 1); boru(Y, 'pas', P, .0125, 8)
        for q in np.linspace(.35, math.pi - .35, n - 3): p = np.array([math.cos(q) * r, yn * math.sin(q) * r * math.cos(ac) + yn * .006, .020 + math.sin(q) * r * math.sin(ac)]); u = np.array([0, -yn * math.sin(ac), math.cos(ac)]) if not kapali else np.array([0, -yn, .1]); boru(Y, 'pas', [p, p + u * .028, p + u * .058], np.array([.0110, .0070, .0010]), 6)
    for s in (-1, 1): boru(Y, 'pas', [(s * r * .96, 0, .018), (s * r * 1.45, .030, .022), (s * r * 1.95, .012, .018), (s * r * 1.45, -.030, .022), (s * r * .96, 0, .018)], .0110, 7)
    V, F = _donel(np.array([.001, .062, .064, .056]), np.array([.022, .022, .018, .012]), 18, (0, 0)); Y.ekle('pas', V, F[:, ::-1], V); boru(Y, 'pas', [(-r, 0, .012), (0, 0, .010), (r, 0, .012)], .010, 6)
    for i in range(9): c = np.array([-.44 - i * .036, -.05 - .06 * math.sin(i * .6), .012]); t = np.linspace(0, 6.283, 11); q = i % 2; boru(Y, 'pas', np.stack([c[0] + np.cos(t) * .023, c[1] + (np.sin(t) * .013 if q else 0 * t), c[2] + (0 * t if q else np.sin(t) * .012)], 1), .0050, 5)
    direk(Y, (-.77, -.08, -.05), (-.76, -.09, .15), .018, .017, 1, 9)
def k_kapan_kapali(Y): k_kapan(Y, True)


def y_kurt(Y): CV._yama(Y, .80, .72, 20, 14); [izler(Y, x, y, a, 4) for x, y, a in ((-.4, -.2, .4), (.1, .3, -1.0))]
def y_kurt2(Y): CV._yama(Y, .62, .70, 14, 14); izler(Y, -.3, .1, .2, 4); [uzun_kemik(Y, x, y, a, .11) for x, y, a in ((.2, -.2, .5), (-.2, .3, 2.0))]
def y_iz(Y): izler(Y, -.42, 0, .0, 6)


CV.PARCA.update({k: v for k, v in globals().items() if k in ('k_totem', 'k_kemik', 'k_les', 'k_kaya', 'k_kaya2', 'k_agac', 'k_kazik', 'k_kapan', 'k_kapan_kapali', 'y_kurt', 'y_kurt2', 'y_iz')})
BUYUK = {'k_in': k_in, 'k_in_yikik': k_in_yikik}


def kur(ad, kol, takim='mavi', don=0.0, zemin=False, govde=True, tohum=4, **_):
    Y = Q.Yapi(ad, tohum, np.array((.3, .03, .02))); Y.don = don; Y.cati = 'pedavra'; BUYUK[ad](Y, zemin); Y.nesne = Y.bitir(kol); Y.tepe, Y.govde = 1.9, 1.3; return Y
