# Kule İttifakı — asker başı: hayalî yüzler (alan modeli), göz, saç, sakal, boyun kesiği. Ölçüler gerçek metre, ön +Y.
# Yerel başlangıç: çenenin altı. Baş boyu .233 m (1,75 m boyda 7,5 baş).
import bpy, math
import numpy as np
from mathutils import Vector
import ag, malzeme as M
from alan import Alan, elips, kapsul, zincir_, kutu, yarim, ayna, gurultu, yay

BAS_YER = np.array([0, .010, 1.517])          # çene altının gövde çerçevesindeki yeri
KESIK_Z, KESIK_N = -.030, np.array([.10, -.20, 1.0]) / np.linalg.norm([.10, -.20, 1.0])        # boynun kesildiği düzlem (yerel)

YUZ = {   # cene: çene eni, burun: (boy, en), kas: kaş çıkıntısı, yanak: elmacık, cokuk: yanak çöküklüğü, dudak, yas: kırışık 0..1, ten, sac, sakal: (biçim, uzunluk m)
    'genc': dict(cene=.96, burun=(1.0, .92), kas=.85, yanak=1.0, cokuk=.35, dudak=1.08, yas=.05, ten=(.50, .295, .205), sac=(.050, .028, .014), sakal=None, goz=(.07, .11, .13), tohum=1),
    'usta': dict(cene=1.03, burun=(1.06, 1.12), kas=1.15, yanak=1.02, cokuk=.55, dudak=.92, yas=.45, ten=(.45, .255, .170), sac=(.018, .012, .009), sakal=('dolu', .013), tohum=2),
    'yarali': dict(cene=1.03, burun=(1.0, 1.05), kas=1.05, yanak=1.08, cokuk=.75, dudak=.86, yas=.35, ten=(.42, .235, .155), sac=(.034, .018, .010), sakal=('kirli', .0032), yara=True, goz=(.075, .095, .070), tohum=3),
    'yasli': dict(cene=1.0, burun=(1.12, 1.10), kas=1.10, yanak=1.05, cokuk=.95, dudak=.78, yas=1.0, ten=(.47, .285, .205), sac=(.30, .285, .265), sakal=('uzun', .036), tohum=4),
}


def bas_alani(y, vox=.0012):
    """Baş ve boyun derisinin uzaklık alanı (yerel)"""
    c, (bb, be), kas, el, cok, du, yas = y['cene'], y['burun'], y['kas'], y['yanak'], y['cokuk'], y['dudak'], y['yas']
    A = Alan((-.105, -.130, -.125), (.105, .135, .245), vox)
    A.ekle(elips((0, -.014, .150), (.0755, .0965, .0835))); A.ekle(elips((0, .030, .165), (.0615, .058, .062)), .03)          # kafatası, alın
    A.ekle(elips((0, .026, .085), (.0560, .060, .078)), .025)                                                             # yüz bloğu
    A.ekle(ayna(kapsul((.0415 * c, .006, .041), (.015 * c, .066, .0145), .0140, .0140)), .024); A.ekle(elips((0, .071, .0145), (.0215 * c, .0155, .0145)), .014)    # çene
    A.ekle(ayna(kapsul((.0440 * c, .000, .045), (.0565, -.006, .095), .0135, .0130)), .022)                                 # çene köşesi → kulak önü
    A.ekle(ayna(elips((.0425, .0560, .0960), (.0190 * el, .0190, .0135))), .022)                                            # elmacık
    A.ekle(ayna(elips((.030, .068, .066), (.021, .018, .026))), .018)                                                        # ağız çevresi
    A.cikar(ayna(elips((.0690 - .0030 * cok, .0600, .0640), (.0130, .0260, .0270))), .024)                                            # yanak çöküğü
    A.cikar(ayna(elips((.083, .040, .148), (.017, .032, .030))), .025)                                                        # şakak
    A.ekle(ayna(zincir_([(.010, .0850, .1310), (.026, .0850 + .0018 * kas, .1365), (.046, .0705, .1345)], [.0068 * kas, .0078 * kas, .0065])), .013)       # kaş kemeri
    A.cikar(ayna(elips((.0315, .0915, .1165), (.0185, .0150, .0118))), .011)                                                    # göz çukuru
    # burun
    A.ekle(kapsul((0, .0800, .1300), (0, .0990 + .006 * (bb - 1), .0960), .0062 * be, .0074 * be), .010); A.ekle(elips((0, .1010 + .012 * (bb - 1), .0885), (.0092 * be, .0098, .0082)), .008)
    A.ekle(ayna(elips((.0115 * be, .0905, .0850), (.0064, .0098, .0066))), .0055); A.cikar(ayna(elips((.0062 * be, .0965, .0798), (.0032, .0052, .0030))), .003)
    # dudaklar
    A.ekle(ayna(zincir_([(0, .0905, .0610), (.0095, .0888, .0622), (.0235, .0765, .0572)], [.0046 * du, .0044 * du, .0022])), .0048)
    A.ekle(ayna(zincir_([(0, .0893, .0510), (.0110, .0870, .0518), (.0225, .0768, .0565)], [.0062 * du, .0052 * du, .0022])), .0046)
    A.cikar(ayna(zincir_([(0, .0965, .0566), (.0105, .0940, .0568), (.0205, .0838, .0564)], [.0016, .0014, .0007])), .0024)
    A.cikar(elips((0, .0950, .0385), (.0170, .0085, .0052)), .009); A.cikar(kapsul((0, .0985, .0680), (0, .0980, .0760), .0022), .005)                # çene üstü oluk, burun altı oluk
    # göz kapakları: göz yuvarının üstünde ince kabuk, badem açıklık
    A.ekle(ayna(elips((.0312, .0715, .1165), (.0143, .0143, .0136))), .0045)
    A.cikar(ayna(elips((.0312, .0870, .1154), (.0126, .0150, .0036 - .0006 * yas), _don(-6))), .0010)
    A.cikar(ayna(elips((.0312, .0715, .1165), (.0124, .0124, .0124))), 0)
    A.ekle(ayna(zincir_([(.0185, .0810, .1215), (.0310, .0850, .1258), (.0445, .0760, .1215)], [.0014, .0021 + .0010 * yas, .0016])), .0045)              # üst kapak kıvrımı
    A.ekle(ayna(zincir_([(.0200, .0815, .1075), (.0310, .0825, .1040), (.0430, .0745, .1080)], .0013 + .0016 * yas)), .006)                            # göz altı torbası
    # kulak
    E = _don(8, 'Z') @ _don(-10, 'X')
    A.ekle(ayna(elips((.0775, -.010, .1080), (.0060, .0165, .0285), E)), .006); A.cikar(ayna(elips((.0845, -.006, .1120), (.0058, .0105, .0185), E)), .004); A.ekle(ayna(elips((.0790, .0010, .1030), (.0038, .0048, .0075))), .004)
    # boyun: kas ve gırtlak
    A.ekle(kapsul((0, -.018, .060), (0, -.030, -.125), .0540, .0610), .022); A.ekle(ayna(kapsul((.050, -.028, .070), (.014, .018, -.105), .0125, .0115)), .016); A.ekle(elips((0, .0270, -.0320), (.0095, .0095, .0130)), .014)
    s = y['tohum'] * 10
    # yüz çizgileri önden izdüşümle açılır: yüzey nerede olursa olsun aynı derinlikte kalır
    IZ = [([(.0165, .0880), (.0240, .0760), (.0290, .0600), (.0300, .0500)], .0026, .0007 + .0016 * yas)]
    if yas > .2:
        IZ += [([(-.001, z - .001), (.016, z), (.032, z + .0012), (.045, z - .003)], .0013, .0008 * yas) for z in (.1575, .1675, .1775)]
        IZ += [([(.0465, .1165 + .002 * a), (.0600, .1165 + .009 * a)], .0010, .0008 * yas) for a in (-1, 0, 1)] + [([(.0045, .1310), (.0058, .1440)], .0013, .0011 * yas)]
    if y.get('yara'): IZ.append((YARA, .0014, .0013, 1))
    A.kabart(lambda x, y_, z: sum(-d * np.exp(-(_iz((x if tek else np.abs(x)), z, L) / g) ** 2) for L, g, d, tek in ((*i, 0)[:4] for i in IZ)) * np.clip((y_ - .030) / .012, 0, 1))
    A.kabart(lambda x, y_, z: gurultu(x, y_, z, 55, s, 2) * .0007 + gurultu(x, y_, z, 260, s + 1, 2) * (.00012 + .00016 * yas))
    return A


YARA = [(.018, .1500), (.0270, .1330), (.0360, .1130), (.0420, .0900), (.0400, .0700)]


def _iz(x, z, L):
    """Önden bakışta (x, z) çizgiye uzaklık"""
    d = 1e9
    for (a, b), (c, e) in zip(L[:-1], L[1:]): u, w = c - a, e - b; t = np.clip(((x - a) * u + (z - b) * w) / (u * u + w * w), 0, 1); d = np.minimum(d, np.hypot(x - a - t * u, z - b - t * w))
    return d


def _don(d, e='Y'):
    a = math.radians(d); c, s = math.cos(a), math.sin(a)
    return np.array({'X': [[1, 0, 0], [0, c, -s], [0, s, c]], 'Y': [[c, 0, s], [0, 1, 0], [-s, 0, c]], 'Z': [[c, -s, 0], [s, c, 0], [0, 0, 1]]}[e])


def _yumru(P, c, r): return np.exp(-(((P - np.array(c)) / np.array(r)) ** 2).sum(1))
def _cift(P, c, r): Q = P.copy(); Q[:, 0] = np.abs(Q[:, 0]); return _yumru(Q, c, r)


def ten_rengi(P, y):
    """Köşe rengi: dudak, burun, yanak kızarıklığı, göz altı, sakal gölgesi, yara, kesit"""
    t = np.array(y['ten'])[None]; C = np.repeat(t, len(P), 0); kar = lambda C, m, r: C * (1 - m[:, None]) + np.array(r)[None] * m[:, None]
    C = kar(C, .42 * _cift(P, (.036, .075, .085), (.022, .03, .020)) + .45 * _yumru(P, (0, .105, .088), (.014, .02, .012)) + .5 * _cift(P, (.080, -.006, .108), (.015, .03, .04)), t[0] * (1.02, .70, .62))
    C = kar(C, .45 * _cift(P, (.031, .085, .107), (.018, .02, .009)), t[0] * (.62, .50, .52))
    d = np.clip(_cift(P, (.0, .092, .0520), (.0215, .012, .0072)) * 1.5 - .25, 0, 1) + np.clip(_cift(P, (.0, .094, .0612), (.0215, .012, .0060)) * 1.5 - .25, 0, 1); C = kar(C, np.clip(d, 0, 1) * .75, t[0] * (.80, .46, .44))
    if y['sakal']: m = _sakal_yer(P); C = kar(C, m * (.55 if y['sakal'][0] == 'kirli' else .4), np.array(y['sac']) * .6 + t[0] * .22)
    m = _sac_yer(P); C = kar(C, m * .6, np.array(y['sac']) * .7 + t[0] * .15)
    if y.get('yara'):
        u = np.where(P[:, 1] > .03, _iz(P[:, 0], P[:, 2], YARA), 1)
        C = kar(C, np.exp(-(u / .0032) ** 2) * .85, (.56, .30, .27))
    return np.clip(C, 0, 1)


def _sakal_yer(P):
    a = np.clip((.082 - P[:, 2]) / .016, 0, 1) * np.clip((P[:, 2] + .012) / .012, 0, 1) * np.clip((P[:, 1] + .006) / .018, 0, 1)
    fav = np.clip((.125 - P[:, 2]) / .02, 0, 1) * np.clip((np.abs(P[:, 0]) - .056) / .006, 0, 1) * np.clip((P[:, 1] + .004) / .008, 0, 1) * np.clip((.030 - P[:, 1]) / .01, 0, 1)
    elma = np.clip(1 - _cift(P, (.036, .078, .088), (.024, .03, .018)) * 1.8, 0, 1); dudak = np.clip(1 - np.maximum(_cift(P, (0, .092, .0560), (.0225, .016, .0098)), 0) * 1.9, 0, 1); burun = np.clip(1 - _yumru(P, (0, .10, .088), (.018, .03, .013)) * 2, 0, 1)
    return np.clip(np.maximum(a * elma, fav), 0, 1) * dudak * burun


def _sac_yer(P):
    x, y_, z = P[:, 0], P[:, 1], P[:, 2]; on = .182 - np.clip(-(y_ - .060) * .0, 0, 1); cizgi = np.where(y_ > .015, .186 - np.clip(np.abs(x) - .035, 0, 1) * .75 + 0, np.interp(y_, [-.10, -.05, -.030, .015], [.045, .060, .118, .150]))
    return np.clip((z - cizgi) / .012, 0, 1) * np.where((np.abs(x) > .074) & (np.abs(y_ + .010) < .022) & (z < .142), 0, 1)


def kil(ad, V, F, yogun, n, boy, renk, kol, yon=None, tohum=0, kalin=.00007, kivrim=.25, yerc=.8, nokta=6):
    """Kıl telleri: yogun (köşe ağırlığı) kadar sık. yon(P, N) → kılın yattığı yön"""
    r = np.random.default_rng(tohum); T = np.vstack([F[:, [0, 1, 2]], F[:, [0, 2, 3]]]); A, B, C = (V[T[:, i]] for i in range(3)); N = np.cross(B - A, C - A); al = np.linalg.norm(N, axis=1); w = al * yogun[T].mean(1) ** 1.3; w = np.clip(w, 0, None)
    i = r.choice(len(T), n, p=w / w.sum()); a, b = r.random((2, n)); q = a + b > 1; a[q], b[q] = 1 - a[q], 1 - b[q]; P = A[i] + (B[i] - A[i]) * a[:, None] + (C[i] - A[i]) * b[:, None]; N = N[i] / (al[i][:, None] + 1e-12)
    Y = yon(P, N) if yon else np.tile([0, 0, -1.0], (n, 1)); Y = Y + r.normal(size=(n, 3)) * .16; Y /= np.linalg.norm(Y, axis=1)[:, None] + 1e-9
    L = boy(P) if callable(boy) else np.full(n, boy); L = L * r.uniform(.55, 1.15, n); t = np.linspace(0, 1, nokta); kv = np.stack([gurultu(P[:, 0], P[:, 1], P[:, 2], 70, tohum + 5 + k) for k in range(3)], 1)
    K = P[:, None] - N[:, None] * .0006 + (N[:, None] * (1 - yerc) + Y[:, None] * yerc) * (L[:, None] * t)[..., None] + N[:, None] * (L[:, None] * t * (1 - t) * .55 * yerc)[..., None] + kv[:, None] * (L[:, None] * t ** 2 * kivrim)[..., None] - np.array([0, 0, 1.0]) * (L[:, None] * t ** 2 * .22)[..., None]
    h = bpy.data.hair_curves.new(ad); h.add_curves([nokta] * n); h.attributes['position'].data.foreach_set('vector', K.astype(np.float32).ravel())
    h.attributes.new('radius', 'FLOAT', 'POINT').data.foreach_set('value', np.tile(kalin * (1 - .75 * t ** 2), n).astype(np.float32))
    o = bpy.data.objects.new(ad, h); kol.objects.link(o); h.materials.append(kil_mat(renk)); return o


def kil_mat(renk):
    ad = 'KI_kil_%.3f_%.3f_%.3f' % tuple(renk); m = bpy.data.materials.get(ad)
    if m: return m
    b = M.Dugum(ad); r = b.n('ShaderNodeHairInfo').outputs['Random']; c = b.renk(r, tuple(x * .55 for x in renk), tuple(min(1, x * 1.9 + .004) for x in renk)); b.bsdf('Base Color', c); b.bsdf('Roughness', .42); b.bsdf('Specular IOR Level', .35); return b.m


def goz_mat(renk=(.085, .060, .035)):
    ad = 'KI_goz_%.3f' % renk[0]; m = bpy.data.materials.get(ad)
    if m: return m
    b = M.Dugum(ad); u = b.xyz(b.n('ShaderNodeAttribute', attribute_name='goz').outputs['Vector']); r = b.h('SQRT', b.topla(b.carp(u[0], u[0]), b.carp(u[2], u[2]))); lif = b.gurultu(b.n('ShaderNodeAttribute', attribute_name='goz').outputs['Vector'], 9, 4, .7)
    c = b.renk(b.ara(r, .42, .50), b.renk(b.ara(b.topla(r, b.carp(lif, .12)), .25, .50), tuple(x * 1.9 for x in renk), tuple(x * .40 for x in renk)), b.renk(b.ara(r, .5, 1.0), (.43, .39, .35), (.36, .20, .16)))
    b.bsdf('Base Color', b.renk(b.ara(r, .175, .205), (.002, .002, .002), c)); b.bsdf('Roughness', .12); b.bsdf('Coat Weight', .8); b.bsdf('Coat Roughness', .02); return b.m


def bas(ad, yuz, kol, sac=True, vox=.0012, kesik=True, yer=BAS_YER, goz_yon=0.0, kapali=0.0):
    """Baş nesneleri: {'ten', 'goz', 'sac'…}. kesik: boyun kesik düzleminde biter ve kesit yüzeyi et rengindedir. Köşeler gövde çerçevesinde."""
    y = YUZ[yuz]; A = bas_alani(y, vox)
    if kesik: A.kes(yarim((0, -.02, KESIK_Z), KESIK_N))
    if kapali: A.ekle(ayna(elips((.0312, .0718, .1165), (.0141, .0140, .0133))), .002)
    V, F = A.ag(); C = ten_rengi(V, y); u = (V - np.array([0, -.02, KESIK_Z])) @ KESIK_N; ks = kesik & (u < .0012)
    if kesik: C[ks] = kesit_rengi(V[ks], y['tohum'])
    o = ag.koy(ad + '_ten', V + yer, F, kol); o.data.attributes.new('ten_renk', 'FLOAT_COLOR', 'POINT').data.foreach_set('color', np.c_[C, np.ones(len(C))].astype(np.float32).ravel()); o.data.attributes.new('kesit', 'FLOAT', 'POINT').data.foreach_set('value', ks.astype(np.float32))
    M.giydir(o, 'ten', renk_ozn='ten_renk', kir=.12, asinma=0, tohum=y['tohum']); N = {'ten': o}
    if not kapali:
        for s in (-1, 1):
            g, uv = ag.kure(f'{ad}_goz{s}', .0121, kol); q = np.array([v.co[:] for v in g.data.vertices]); a = math.radians(goz_yon); R = np.array([[math.cos(a), -math.sin(a), 0], [math.sin(a), math.cos(a), 0], [0, 0, 1]]); g.data.vertices.foreach_set('co', (q @ R.T + np.array([.0312 * s, .0715, .1165]) + yer).astype(np.float32).ravel()); g.data.attributes.new('goz', 'FLOAT_VECTOR', 'POINT').data.foreach_set('vector', (np.where(q[:, 1:2] > 0, q, q + np.array([.03, 0, 0])) / .0121).astype(np.float32).ravel()); g.data.materials.append(goz_mat(y.get('goz', (.085, .060, .035)))); g.data.update(); N[f'goz{s}'] = g
    th = y['tohum'] * 100; W = V + yer; bak = lambda P: P - yer
    ks_w = _cift(V, (.0215, .090, .1385), (.0125, .02, .0034)) + _cift(V, (.040, .080, .1385), (.0110, .02, .0032)); ks_w = np.where(ks_w > .30, ks_w, 0)
    N['kas'] = kil(ad + '_kas', W, F, ks_w, 700, .0085, tuple(np.array(y['sac']) * .9), kol, lambda P, N_: np.c_[np.sign(P[:, 0]), np.full(len(P), -.2), np.full(len(P), .28)], th, .00007, .05)
    kr = np.where((np.abs(_cift(V, (.0312, .0815, .1205), (.0125, .010, .0016))) > .45), 1.0, 0)
    if kr.sum() > 8: N['kirpik'] = kil(ad + '_kirpik', W, F, kr, 170, .0060, (.012, .008, .006), kol, lambda P, N_: np.c_[np.sign(P[:, 0]) * .3, np.ones(len(P)), np.full(len(P), .35)], th + 1, .00006, .02)
    if sac: N['sac'] = kil(ad + '_sac', W, F, _sac_yer(V), 26000, lambda P: .024 + .018 * np.clip((bak(P)[:, 2] - .12) / .08, 0, 1), y['sac'], kol, lambda P, N_: _sac_yon(bak(P), N_), th + 2, .00008, .35, .86, 7)
    if y['sakal']:
        b, L = y['sakal']; w = _sakal_yer(V); w = np.where(w > .15, w, 0); N['sakal'] = kil(ad + '_sakal', W, F, w, {'kirli': 9000, 'dolu': 30000, 'uzun': 26000}[b], (lambda P: np.full(len(P), L)) if b != 'uzun' else (lambda P: L * (.35 + .75 * np.clip((.070 - bak(P)[:, 2]) / .05, 0, 1))), y['sac'], kol, lambda P, N_: np.c_[P[:, 0] * 3, np.full(len(P), .22), -np.ones(len(P))], th + 3, .000075, .5 if b != 'kirli' else .1, .35 if b == 'kirli' else .72)
    return N


def _sac_yon(P, N):
    c = np.array([0, -.035, .215]); D = P - c; D[:, 2] -= .02; D[:, 1] += np.where(P[:, 1] > .02, .055, 0); D -= N * (D * N).sum(1)[:, None]; return D / (np.linalg.norm(D, axis=1)[:, None] + 1e-6) + np.c_[np.sign(P[:, 0]) * .1, np.zeros(len(P)), np.full(len(P), -.25)]


def kesit_rengi(P, tohum=0):
    """Boyun kesiti: deri kenarı, kas, omur, soluk borusu"""
    x, y = P[:, 0], P[:, 1] + .028; r = np.hypot(x, y); n = gurultu(P[:, 0], P[:, 1], P[:, 2], 160, tohum, 3); C = np.array([.155, .012, .008])[None] * (1 + .55 * n[:, None])
    kar = lambda C, m, c: C * (1 - m[:, None]) + np.array(c)[None] * m[:, None]
    C = kar(C, np.clip((r - .047) / .004, 0, 1), (.36, .12, .075)); C = kar(C, np.clip((.0135 - np.hypot(x, y + .006)) / .002, 0, 1), (.50, .38, .26)); C = kar(C, np.clip((.0045 - np.hypot(x, y + .006)) / .0015, 0, 1), (.10, .012, .008))
    return np.clip(kar(C, np.clip((.0075 - np.hypot(x, y - .030)) / .0015, 0, 1), (.018, .003, .003)), 0, 1)
