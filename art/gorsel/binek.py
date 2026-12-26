# Kule İttifakı — binekli birlikler (Ajan 10): savaş atının takımı (örtü, eyer, üzengi, dizgin, alın zırhı) ve iki binici: atlı (knight), Baş Komutan (commander).
# Binici kendi çerçevesinde (asker.py) kurulur ve atın gövdesine OTURMA kadar yukarı bağlanır; at at.py'nin ölçüsündedir.
#
#   T = kur('knight', kol)            → Takim(at nesneleri, binici)      N: kemik sırası
#   canlandir(T, at_poz, binici_poz)  → pozlanmış kopyalar (önizleme)
import math, os
import bpy
import numpy as np
from mathutils import Matrix, Vector
import ag, malzeme as M, asker as K, birlik as BL, plaka as PL, at as H
from alan import Alan, elips, kapsul, yarim, ayna, kutu, gurultu, yay
from asker import v3, birim, ss, agirlik, AD, NO, _m4, don
from at import AAD, ANO

EK2 = ['pel2', 'dizgin']                                    # pelerinin alt yarısı; dizginin ele bağlı ucu
KEMIK = AD + EK2 + AAD; NK = {k: i for i, k in enumerate(KEMIK)}
OTUR = v3(0, -.050, .735)                                   # binici çerçevesinin at içindeki yeri
UZENGI = v3(.372, .115, .175)                               # bilek (binici çerçevesi, sağ)
GEM = v3(.056, 1.392, 1.478); EL0 = v3(-.050, .335, 1.700)  # gem halkası; dizginin elde bittiği yer (at çerçevesi)
OTURUS = dict(ayakR=UZENGI, ayakL=UZENGI * [-1, 1, 1], tabanR=(4, -14), tabanL=(4, 14), dizR=(1.05, 1, .15), dizL=(-1.05, 1, .15), elL=(EL0 - OTUR + v3(-.010, -.085, -.030)), dirsekL=(-1, -.55, -.35), silahL=(.25, .30, 1), pelvis=(-2, 0, 0), spine=(-1, 0, 0), spine2=(0, 0, 0))



def kirp(V, F, c):
    """Ağı c = 0 çizgisinden keser; c > 0 kalır"""
    F = np.asarray(F); F = np.concatenate([F[:, [0, 1, 2]], F[:, [0, 2, 3]]]) if F.shape[1] == 4 else F; c = np.asarray(c, float); s = c > 0; n = s[F].sum(1); K_ = [F[n == 3]]; Y, no = [], {}
    def ara(i, j):
        a = (min(i, j), max(i, j))
        if a not in no: t = c[a[0]] / (c[a[0]] - c[a[1]]); no[a] = len(V) + len(Y); Y.append(V[a[0]] * (1 - t) + V[a[1]] * t)
        return no[a]
    ek = []
    for f in F[(n == 1) | (n == 2)].tolist():
        while not (s[f[0]] and not s[f[2]]) : f = f[1:] + f[:1]          # ilk köşe içeride, son köşe dışarıda
        if s[f[1]]: a, b = ara(f[1], f[2]), ara(f[0], f[2]); ek += [(f[0], f[1], a), (f[0], a, b)]
        else: ek.append((f[0], ara(f[0], f[1]), ara(f[0], f[2])))
    F = np.concatenate([K_[0], np.array(ek, F.dtype).reshape(-1, 3)]); V = np.concatenate([V, np.array(Y, V.dtype).reshape(-1, 3)]); k, t = np.unique(F, return_inverse=True); return V[k], t.reshape(-1, 3)


def en_buyuk(V, F):
    """Yalnız en büyük bağlı parça"""
    e = np.arange(len(V))
    while True:
        m = e[F].min(1); y = e.copy(); np.minimum.at(y, F.ravel(), np.repeat(m, 3)); y = y[y]
        if (y == e).all(): break
        e = y
    b = np.bincount(e[F[:, 0]]).argmax(); F = F[e[F[:, 0]] == b]; k, t = np.unique(F, return_inverse=True); return V[k], t.reshape(-1, 3)


class Koyan:
    """At takımının parçalarını kurar: iskelet yok, köşe grupları at kemiklerinin adını taşır"""
    def __init__(s, ad, kol, renk, sus=0, tohum=0): s.ad, s.kol, s.renk, s.sus, s.t, s.N = ad, kol, np.array(renk), sus, tohum, {}; s.V, s.F = H.at_ag(); s._a = None

    def bagla(s, o, W):
        W = np.where(W < .012, 0, W); W = W / np.maximum(W.sum(1, keepdims=True), 1e-9); q = np.rint(W * 64).astype(np.int32)
        for i in np.nonzero(q.any(0))[0]:
            g = o.vertex_groups.new(name=AAD[i] if i < len(AAD) else 'dizgin')
            for v in np.unique(q[:, i]):
                if v: g.add(np.nonzero(q[:, i] == v)[0].tolist(), v / 64, 'REPLACE')
        return o

    def tak(s, ad, o, W, mal, uv=None, renk=None, boya=None, ozn=None, **ayar):
        bpy.context.view_layer.update(); o.data.transform(o.matrix_world); o.matrix_world = Matrix(); P = np.array([v.co[:] for v in o.data.vertices])
        if boya is not None: o.data.attributes.new('boya', 'FLOAT_COLOR', 'POINT').data.foreach_set('color', np.c_[boya, np.ones(len(boya))].astype(np.float32).ravel()); ayar['renk_ozn'] = 'boya'
        if ozn is not None: o.data.attributes.new('altin', 'FLOAT', 'POINT').data.foreach_set('value', np.asarray(ozn, np.float32)); ayar['altin_ozn'] = 'altin'
        if uv is not None and len(uv) == len(o.data.loops) and len(uv) != len(P): o.data.uv_layers.new(name='metre').data.foreach_set('uv', np.asarray(uv, np.float32).ravel()); uv = None
        M.giydir(o, mal, renk=renk, uv=uv, tohum=s.t, **ayar); o.name = f'{s.ad}_{ad}'; s.N[ad] = o
        if isinstance(W, str): A = np.zeros((len(P), len(AAD)), np.float32); A[:, ANO[W]] = 1; W = A
        elif W is None: W = H.at_agirlik(P)
        elif callable(W): W = W(P)
        return s.bagla(o, W)

    def alan(s):
        if s._a is None: s._a = H.govde(Alan((-.42, -1.0, .60), (.42, 1.56, 2.18), .008))
        return s._a

    def cevre(s, C, n, on, e, say=49, a0=0, a1=360):
        """Atın çevresini saran halka: C'den geçen, n'ye dik düzlemde yüzey noktaları (e m dışında)"""
        n = birim(n); f = birim(np.asarray(on, float) - n * (np.asarray(on, float) @ n)); g = np.cross(n, f); w = np.radians(np.linspace(a0, a1, say)); D = np.outer(np.cos(w), f) + np.outer(np.sin(w), g); r = np.linspace(.01, .50, 160); P = np.asarray(C) + D[:, None, :] * r[None, :, None]; d = s.alan().oku(P.reshape(-1, 3)).reshape(say, -1); i = np.argmax(d > 0, 1); return P[np.arange(say), i] + D * e

    def yuzde(s, P, e, yon):
        """Noktaları yon boyunca dışarı iterek yüzeyin e m üstüne taşır"""
        P = np.asarray(P, float); r = np.linspace(-.10, .20, 150); Q = P[:, None] + np.asarray(yon, float)[None if np.ndim(yon) == 1 else slice(None), None] * r[None, :, None]; d = s.alan().oku(Q.reshape(-1, 3)).reshape(len(P), -1); i = np.argmax(d > e, 1); return Q[np.arange(len(P)), i]

    def serit(s, ad, Q, gen, en, W, kapali=False, kalin=.0035, mal='deri', renk=(.070, .032, .015), sik=4, **ayar):
        Q = H.egri(Q, sik) if not kapali else np.asarray(Q, float); gen = np.asarray(gen, float); n = len(Q) - 1; mer = Q.mean(0); T = np.gradient(Q, axis=0); T /= np.linalg.norm(T, axis=1)[:, None] + 1e-9; L = float(np.linalg.norm(np.diff(Q, axis=0), axis=1).sum()); G = np.repeat(gen[None], len(Q), 0) if gen.ndim == 1 else gen; G = G - T * (G * T).sum(1, keepdims=True); G /= np.linalg.norm(G, axis=1)[:, None] + 1e-9
        def f(u, v): t = u * n; i = min(int(t), n - 1); return tuple(Q[i] + (Q[i + 1] - Q[i]) * (t - i) + G[i] * (v - .5) * en)
        o, uv = ag.yuzey(ad, f, n, 4, s.kol, cu=False, kalin=kalin); o['iki_yuz'] = 1; return s.tak(ad, o, W, mal, uv * [L, en], renk=renk, **{**dict(kir=.3, asinma=.45), **ayar})

    # --- at
    def at(s, ortulu=True):
        V, F = s.V, s.F; o = ag.koy('at', V, F.tolist(), s.kol); C = H.don_rengi(V); W = yay(H.at_agirlik(V), F, 14); s.tak('at', o, W, 'kil', np.c_[np.arctan2(V[:, 0], V[:, 2] - 1.15) * .3, V[:, 1]], boya=C, kir=.22, asinma=0.0, ortu=.10)
        s.tak('at_payi', ag.koy('at_payi', V[:4], [(0, 1, 2)], s.kol), 'at', 'deri'); bpy.data.objects.remove(s.N.pop('at_payi'))
        for sg, t in ((1, 'R'), (-1, 'L')): q, uv = ag.kure('goz', .0245, s.kol, yer=tuple(H.GOZ * [sg, 1, 1])); s.tak('goz' + t, q, 'kafa', 'boya', uv, renk=(.012, .007, .004), kir=0, asinma=0)
        for i, (P, Fc, U, w) in enumerate(H.yele()): o = ag.koy('yele', P, Fc, s.kol); s.tak(f'yele{i}', o, np.repeat(H.at_agirlik(w[None]), len(P), 0), 'kil', U, boya=np.full((len(P), 3), .009), kir=.1, asinma=0, ortu=0)
        for i, (P, Fc, U, w) in enumerate(H.kuyruk()): o = ag.koy('kuyruk', P, Fc, s.kol); s.tak(f'kuyruk{i}', o, H.kuyruk_agirlik(P), 'kil', U, boya=np.full((len(P), 3), .009), kir=.1, asinma=0, ortu=0)

    # --- örtü: gövdenin üstüne serilen kumaş; en geniş yerden aşağı düz sarkar
    def _ortu_ham(s, alt, vox=.0075):
        A = H.govde(Alan((-.52, -1.14, alt - .06), (.52, .94, 1.72), vox), False, False); A.sis(.016); A.d = np.minimum.accumulate(A.d[:, :, ::-1], axis=2)[:, :, ::-1].copy()
        def kv(x, y, z):
            t = ss(1.28, alt, z); a = np.arctan2(x / .30, (y + .12) / .78); n = gurultu(x, y, z * .4, 3.2, 41 + s.t, 2); return t * (.016 + .013 * np.sin(a * 15 + 4 * n) + .006 * np.sin(a * 27 + 5 * n + 1)) + .0035 * gurultu(x, y, z, 11, 43, 2)
        return A.kabart(kv)

    def ortu(s, alt=.74, arma=1.0, yirt=.011):
        yol = os.path.join(K.ONB, f'ortu_{H._K}_{alt}_{s.t}_{hash_(s._ortu_ham, Koyan.ortu)}.npz')
        if os.path.exists(yol): z = np.load(yol); V, F = z['V'], z['F']
        else:
            V, F = s._ortu_ham(alt).ag(1); by = [(0, .44, 1.235), (0, .655, 1.480), (0, .835, 1.695)]
            kes = [H._bas(kapsul(by[0], by[1], .318, .250), .62)[0], H._bas(kapsul(by[1], by[2], .250, .20), .60)[0], kapsul((0, .34, 1.62), (0, .60, 1.80), .10)[0], kapsul((0, -.80, 1.43), (0, -1.05, 1.40), .050, .062)[0],
                lambda x, y, z: np.maximum(np.abs(x) - .006 - .20 * np.clip(1.02 - z, 0, 1), .2 - y), lambda x, y, z: z - (alt + yirt * gurultu(x, y, z * 0, 14, 3, 2) + .006 * gurultu(x, y, z * 0, 60, 4, 2))]          # boyun, kuyruk, önde yırtmaç, etek ucu
            for f in kes: V, F = kirp(V, F, f(*V.T))
            V, F = en_buyuk(V, F); np.savez(yol, V=V, F=F.astype(np.int32))
        x, y, z = V.T; X = np.abs(x); C = np.repeat(s.renk[None], len(V), 0); al, ko = np.zeros(len(V)), np.zeros(len(V))
        alt_c = lambda x, y, z: z - (alt + yirt * gurultu(x, y, z * 0, 14, 3, 2)); on = np.abs(y) > 0; gz = alt_c(x, y, z); yan = X > .10
        for y0, z0, k in ((-.555, 1.080, 1.55), (.395, 1.030, 1.05)): ko = np.maximum(ko, K.ornekle(lambda a, b, k=k: K.kule(a - y0, b - z0, k * arma)[1], y, z, e=.0030) * yan); al = np.maximum(al, K.ornekle(lambda a, b, k=k: K.kule(a - y0, b - z0, k * arma)[0], y, z, e=.0030) * yan)
        serit = lambda h, a, b: np.clip(.5 + np.minimum(h - a, b - h) / .0075, 0, 1); al = np.maximum(al, serit(gz, .026, .052))
        if s.sus:
            al = np.maximum(al, serit(gz, .066, .076)); al = np.maximum(al, serit(gz, .156, .166)); q = np.arctan2(x / .3, (y + .12) / .78) * .62 * 40; h = gz - .116
            al = np.maximum(al, np.clip(.5 + (.0075 - np.abs(h - .024 * np.sin(q)) / np.sqrt(1 + (.024 * 40 * .75 * np.cos(q)) ** 2)) / .0075, 0, 1) * (np.abs(h) < .034)); al = np.maximum(al, np.clip(.5 + (.0105 - np.hypot(((q / math.pi) % 1 - .5) * .062, h)) / .0075, 0, 1))
        C = C * (1 - .65 * ko)[:, None]
        def W(P):
            x, y, z = P.T; A = np.zeros((len(P), len(AAD)), np.float32); on, ar = ss(-.10, .30, y), ss(-.12, -.42, y); t = ss(1.24, .80, z); of, ob = ss(.05, .32, y) * t, ss(-.15, -.42, y) * t; sag = ss(-.05, .05, x)
            for k, w in (('at', (1 - on - ar) * (1 - of - ob)), ('ato', on * (1 - of)), ('ata', ar * (1 - ob)), ('oFR', of * sag), ('oFL', of * (1 - sag)), ('oBR', ob * sag), ('oBL', ob * (1 - sag))): A[:, ANO[k]] = np.maximum(w, 0)
            return A
        o = ag.koy('ortu', V, F.tolist(), s.kol); o['iki_yuz'] = 1; s.tak('ortu', o, W, 'yun', np.c_[np.where(np.abs(y + .15) < .75, y, x), z + X * .5], renk=tuple(s.renk), boya=C, ozn=al, kir=.42, asinma=.5)

    # --- eyer ve üzengi
    def eyer(s):
        def kur():
            G = H.govde(Alan((-.36, -.46, .98), (.36, .40, 1.86), .0055), False, False); A = G.kopya().sis(.040); ic = G.kopya().sis(.020)
            A.kes((lambda x, y, z: np.hypot(np.maximum(0, np.abs(y + .035) - .11), np.maximum(0, 1.27 - z)) - .10, v3(-9, -9, -9), v3(9, 9, 9)), .01); A = A.kabuk(ic); A.ekle(kapsul((0, .14, 1.505), (0, -.22, 1.515), .085, .100), .05); A.ekle(ayna(kapsul((.05, .10, 1.500), (.07, -.20, 1.505), .060, .070)), .04)
            A.ekle(elips((0, .205, 1.625), (.142, .034, .125), don(14)), .025); A.ekle(elips((0, -.300, 1.640), (.215, .036, .165), don(-16)), .025); A.ekle(ayna(kapsul((.130, .185, 1.530), (.185, .150, 1.420), .030, .024)), .03); A.ekle(ayna(kapsul((.190, -.270, 1.560), (.215, -.200, 1.440), .034, .026)), .03)
            A.cikar(elips((0, -.055, 1.825), (.225, .215, .235)), .02); return A.kabart(lambda x, y, z: .0018 * gurultu(x, y, z, 26, 5, 2))
        yol = os.path.join(K.ONB, f'eyer_{H._K}_{hash_(Koyan.eyer)}.npz')
        if os.path.exists(yol): z = np.load(yol); V, F = z['V'], z['F']
        else: V, F = kur().ag(1); np.savez(yol, V=V, F=F.astype(np.int32))
        o = ag.koy('eyer', V, F.tolist(), s.kol); s.tak('eyer', o, 'at', 'deri', renk=(.105, .036, .018) if s.sus else (.085, .040, .019), kir=.3, asinma=.5); A_ = None
        for ad, y0, z0, rx, rz, eg, w0 in (('kas', .205, 1.625, .142, .125, 14, 62), ('kas', -.300, 1.640, .215, .165, -16, 74)):          # iki kaşın kenarında pirinç şerit
            Q = don(eg); P = [v3(0, y0, z0) + Q @ v3(math.sin(R(a)) * (rx + .001), 0, math.cos(R(a)) * (rz + .001)) for a in np.linspace(-w0, w0, 31)]; c, uv = ag.boru('kas', [tuple(p) for p in P], .0085, s.kol, n=8, alt=2); s.tak(f'eyerkas{0 if y0 > 0 else 1}', c, 'at', 'pirinc', uv, asinma=.6)
        for sg, t in ((1, 'R'), (-1, 'L')):
            u = (UZENGI + OTUR) * [sg, 1, 1]; tb = u + v3(0, .035, -.100); ust = v3(sg * .262, .015, 1.420); s.serit('uzkayis' + t, [ust, v3(sg * .318, .035, 1.250), v3(sg * .352, .075, 1.080), tb + v3(0, 0, .175)], (0, 1, 0), .034, 'at')
            k = [tb + v3(sg * x, 0, z) for x, z in ((-.066, .004), (-.070, .050), (-.050, .105), (0, .160), (.050, .105), (.070, .050), (.066, .004))]; c, uv = ag.boru('uz', [tuple(p) for p in k], [.0062, .0060, .0060, .0075, .0060, .0060, .0062], s.kol, n=10); s.tak('uzengi0' + t, c, 'at', 'pirinc' if s.sus else 'celik', uv, asinma=.5)
            o = ag.kutu('uzt', (.142, .070, .0085), s.kol, Matrix.Translation(tb), pah=.003); s.tak('uzengi1' + t, o, 'at', 'pirinc' if s.sus else 'celik', asinma=.6)

    # --- başlık, gem, dizgin
    def dizgin(s):
        d = birim(v3(0, .684, -.729)); n = birim(v3(0, .729, .684)); mal = dict(renk=(.055, .024, .012))
        s.serit('burunluk', s.cevre((0, 1.300, 1.615), d, n, .0045, 61), d, .028, 'kafa', True, **mal); s.serit('alinkayis', s.cevre((0, 1.115, 1.905), birim(v3(0, .62, -.78)), n, .0045, 41, -118, 118), d, .026, 'kafa', True, **mal)
        for sg, t in ((1, 'R'), (-1, 'L')):
            P = s.yuzde([(sg * .02, 1.035, 1.985), (sg * .02, 1.075, 1.890), (sg * .02, 1.160, 1.770), (sg * .02, 1.270, 1.640), (sg * .02, 1.375, 1.490)], .0050, (sg, 0, 0)); s.serit('yanak' + t, P, (0, .7, .7), .024, 'kafa', **mal); g = P[-1] + v3(sg * .005, 0, 0)
            c, uv = ag.boru('hal', [tuple(g + v3(0, math.cos(w), math.sin(w)) * .030) for w in np.linspace(0, 2 * math.pi, 17)], .0050, s.kol, n=8, alt=2, kapak=False); s.tak('gem0' + t, c, 'kafa', 'pirinc' if s.sus else 'celik', uv)
            for i, (y, z) in enumerate(((1.075, 1.890), (1.235, 1.690))): q = s.yuzde([(sg * .02, y, z)], .0075, (sg, 0, 0))[0]; k, uv = ag.kure('dg', .0135, s.kol); k.matrix_world = Matrix.Translation(q) @ Matrix.Diagonal((.5, 1, 1, 1)); s.tak(f'gem{i + 1}{t}', k, 'kafa', 'pirinc', uv, asinma=.6)
            # dizgin: gemden sol ele. Ağırlık gemde baş, elde 'dizgin' kemiği; arada boynun yanından geçer
            y0 = g + v3(0, -.030, 0); Q = [y0, y0 * .72 + EL0 * .28 + v3(sg * .085, 0, -.075), y0 * .40 + EL0 * .60 + v3(sg * .125, 0, -.060), EL0 + v3(sg * .030, .040, -.004), EL0 + v3(sg * .004, 0, -.010)]
            def W(P, y0=y0): t = ss(0, 1, np.clip(((P - y0) @ (EL0 - y0)) / ((EL0 - y0) @ (EL0 - y0)), 0, 1)); A = np.zeros((len(P), len(AAD) + 1), np.float32); A[:, ANO['kafa']] = 1 - t; A[:, len(AAD)] = t; return A
            s.serit('dizgin' + t, Q, (0, 0, 1), .017, W, sik=9, kalin=.004, **mal)

    def alinzirhi(s):
        """Baş Komutan'ın atı: çelik alın zırhı, göz çanağı, ortada çiçek; kulak arasında küçük tuğ"""
        def kur():
            lo, hi = (-.17, .92, 1.40), (.17, 1.56, 2.06); G = H.govde(Alan(lo, hi, .0045)); A = G.kopya().sis(.0150); ic = G.kopya().sis(.0060); p0, d, n = v3(0, 1.110, 1.835), birim(v3(0, .684, -.729)), birim(v3(0, .729, .684))
            A.kabart(lambda x, y, z: .0080 * np.exp(-np.abs(x) / .010) + .0045 * np.exp(-(((y - 1.11) * d[1] + (z - 1.835) * d[2] - .16) / .006) ** 2)); A = A.kabuk(ic); A.kes((lambda x, y, z: -((y - p0[1]) * n[1] + (z - p0[2]) * n[2]) - .012 + .10 * np.clip(np.abs(((y - p0[1]) * d[1] + (z - p0[2]) * d[2]) - .06) - .10, 0, 1), v3(-9, -9, -9), v3(9, 9, 9)))
            A.kes((lambda x, y, z: np.abs((y - p0[1]) * d[1] + (z - p0[2]) * d[2] - .120) - .225, v3(-9, -9, -9), v3(9, 9, 9))); A.cikar(ayna(elips(H.GOZ + v3(.02, 0, 0), (.055, .038, .036)))); A.cikar(ayna(kapsul((.056, 1.030, 1.93), (.056, 1.050, 2.14), .042, .040))); return A
        yol = os.path.join(K.ONB, f'alinz_{H._K}_{hash_(Koyan.alinzirhi)}.npz')
        if os.path.exists(yol): z = np.load(yol); V, F = z['V'], z['F']
        else: V, F = kur().ag(1); np.savez(yol, V=V, F=F.astype(np.int32))
        d, n = birim(v3(0, .684, -.729)), birim(v3(0, .729, .684)); P = V - v3(0, 1.110, 1.835); t, q, x = P @ d, P @ n, np.abs(V[:, 0]); e = np.linalg.norm((V - H.GOZ * np.c_[np.sign(V[:, 0]), np.ones(len(V)), np.ones(len(V))]) * [.6, 1, 1.05], axis=1); ad_ = lambda *a: np.clip(.5 + np.min(a, 0) / .0045, 0, 1); f = t * 34
        g = np.max([ad_(.049 - e), ad_(t - .322), ad_(-.082 - t), ad_(.006 - q), ad_(.0055 - np.abs(t - .16)), ad_(.0055 - x, t - .02), ad_(.0036 - np.abs(x - .026 - .012 * np.sin(f)), t - .175, .305 - t)], 0); o = ag.koy('alinz', V, F.tolist(), s.kol); o['iki_yuz'] = 1; s.tak('alinzirhi', o, 'kafa', 'celik', ozn=g, asinma=.35, kir=.15); c = v3(0, 1.110, 1.835) + d * .045
        r0 = float(s.yuzde([c], .0135, n)[0] @ n - c @ n); R_ = Vector(n).to_track_quat('Z', 'Y').to_matrix().to_4x4(); o, uv, b = ag.donel('cicek', [(.0, .062), (.0035, .052), (.0080, .018), (.0170, .012), (.0330, .007), (.0360, .0)], s.kol, n=48, mat=Matrix.Translation(c + n * (r0 + .002)) @ R_, bic=lambda a, t, x, y, z: (x * (1 + .10 * math.cos(a * 8) * (t > .5)), y * (1 + .10 * math.cos(a * 8) * (t > .5)), z)); _disa(o); s.tak('cicek', o, 'kafa', 'pirinc', uv * b)
        r = np.random.default_rng(5); k0 = v3(0, 1.050, 2.005)
        for i in range(7): w = (i - 3) / 3; Q = [k0 + v3(w * .008, 0, 0), k0 + v3(w * .020, .006, .070), k0 + v3(w * .045, -.030, .135), k0 + v3(w * .062, -.085, .140 - .02 * abs(w)), k0 + v3(w * .070, -.130, .085)]; P, Fc, U = H.tutam(Q, .012, .005, (0, .5, .8), .004, 700 + i, nu=7, nv=18); o = ag.koy('atug', P, Fc, s.kol); s.tak(f'attug{i}', o, 'kafa', 'yun', U, boya=np.repeat(s.renk[None], len(P), 0), renk=tuple(s.renk), kir=.1, asinma=.1)


R = math.radians


def hash_(*f):
    import hashlib, inspect; return hashlib.md5(''.join(inspect.getsource(x) for x in f).encode()).hexdigest()[:6]


def _kil(b, r, o):
    """At derisi ve kıl: renk köşeden, kısa tüy parıltısı"""
    c = b.n('ShaderNodeAttribute', attribute_name='boya').outputs['Color']; u, v = b.uv(); t = b.gurultu(b.birlestir(b.carp(u, 900), b.carp(v, 70), 0), 1.0, 3, .6); g = b.gurultu(b.yer(), 7, 5, .6); c = b.acik(c, b.carp(b.sayi(t, .72, 1.30), b.sayi(g, .82, 1.20))); b.bsdf('Specular IOR Level', .50 if o.get('ortu') else .22); b.bsdf('Sheen Weight', .12 if o.get('ortu') else 0.0)
    M._bitir(b, c, 0.0, b.sayi(t, .36, .56), b.kabart(t, .0010, .55), o, r, .6, .004, film=.6)


M.RENK['kil'] = (.15, .062, .026); M.KUR['kil'] = _kil


# ================================================================ biniciler
class Atli(PL.Plakali):
    """Zincir + plaka binici, armalı üstlük, siperli miğfer, kılıç ve kalkan"""
    def kapitone(s): pass
    def kin(s): pass

    def pelerin(s): s.pelerin_at()

    def pelerin_at(s, boy=1.0):
        """Eyerin arka kaşını aşıp sağrıya yayılan pelerin: üst yarısı 'cape', alt yarısı 'pel2' kemiğinde"""
        n = s.y['en']; r_ = np.random.default_rng(3).random(6) * 6.28; e = v3(0, 0, 0); yol = H.egri([(-.122, 1.440), (-.178, 1.290), (-.262, 1.160), (-.385, 1.050), (-.520, .910), (-.640, .740)] if boy < 1.05 else [(-.122, 1.440), (-.180, 1.290), (-.270, 1.160), (-.410, 1.050), (-.580, .890), (-.740, .690)], 10); L = np.r_[0, np.cumsum(np.hypot(*np.diff(yol, axis=0).T))]; L /= L[-1]; T = np.gradient(yol, axis=0); T /= np.linalg.norm(T, axis=1)[:, None]
        def f(u, v):
            a = (u - .5) * 2; y, z = np.interp(v, L, yol[:, 0]), np.interp(v, L, yol[:, 1]); ny, nz = -np.interp(v, L, T[:, 1]), np.interp(v, L, T[:, 0]); g = (.150 + .200 * v ** .9 * boy) * n; kv = (.006 + .030 * v) * math.sin(a * 9.5 + r_[0] + .9 * math.sin(a * 4 + r_[1])) + .010 * v * math.sin(a * 21 + r_[2]); d = -.110 * abs(a) ** 2.4 * v * (1.2 if v > .3 else v * 4); return a * g, y - ny * (kv + d) * (1 if ny < 0 else -1) + (.095 * abs(a) ** 3) * (1 - v) ** 1.5, z + abs(nz) * (kv + d) - .035 * a * a * (1 - v)
        o, uv = ag.yuzey('pelerin', f, 130, 170, s.kol, kalin=.0045); PL._disa(o); P = np.array([v.co[:] for v in o.data.vertices]); U = np.array(uv); C = np.repeat((s.renk * .85)[None], len(P), 0); k = np.minimum(1 - U[:, 1], np.minimum(U[:, 0], 1 - U[:, 0]) * .45); al = np.clip(.5 + (.022 - k) / .006, 0, 1)
        if s.sus: al = np.maximum(al, np.clip(.5 + (.006 - np.abs(k - .042)) / .006, 0, 1)); kl = lambda i: K.ornekle(lambda a, b: K.kule(a, b, 1.35)[i], (U[:, 0] - .5) * .56, .60 - U[:, 1], e=.0022); al = np.maximum(al, kl(0)); C = C * (1 - .65 * kl(1))[:, None]
        o['iki_yuz'] = 1; o.data.attributes.new('boya', 'FLOAT_COLOR', 'POINT').data.foreach_set('color', np.c_[C, np.ones(len(C))].astype(np.float32).ravel()); o.data.attributes.new('altin', 'FLOAT', 'POINT').data.foreach_set('value', al.astype(np.float32)); M.giydir(o, 'yun', uv=uv * [.62, 1.15], renk_ozn='boya', altin_ozn='altin', kir=.35, asinma=.4, **s.mk); o.name = f'{s.ad}_pelerin'; s.N['pelerin'] = o; t = ss(.06, .22, U[:, 1])[:, None]; w2 = ss(.42, .72, U[:, 1])
        W = agirlik(np.c_[P[:, 0], P[:, 1], np.full(len(P), 1.40)]) * (1 - t); W[:, NO['cape']] += t[:, 0] * (1 - w2); s.bagla(o, W); g = o.vertex_groups.new(name='pel2')
        for i in np.nonzero(w2 * t[:, 0] > .01)[0]: g.add([int(i)], float(w2[i] * t[i, 0]), 'REPLACE')

    def kemer(s): K.Asker.kemer(s); s.dizlik(); s.boyunluk(.74); s.omuzluk(); s.pelerin()

    def zincir(s):
        def kur():
            A = s._zin_ham().kopya(); A.kabart(lambda x, y, z: -.0110 * ss(1.02, .95, z) * ss(.70, .77, z)); ic = A.kopya().sis(-s.kal); A.kes(yarim((0, 0, .735), (0, 0, 1))); A.cikar(ayna(K._ote(K.OMUZ + K.KD * .165, K.KD))); A.cikar(elips((0, -.010, 1.475), (.078, .078, .060))); A.cikar(kutu((0, .2, .70), (.012, .2, .15))); A.cikar(kutu((0, -.2, .70), (.012, .2, .15))); return A.kabuk(ic)
        V, F = s.alan('zincir_at', kur); s.parca('zincir', V, F, s.etek_ag(V), 'zincir', K.uv_gov(V, F), kir=.35, asinma=.3)
        def kol():          # plakaların arasından görünen zincir kol
            A = Alan((.17, -.16, .80), (.64, .16, 1.42), min(s.vox, .0032)); k = .35 + .65 * s.y['kas']; A.ekle(kapsul(K.OMUZ + K.KD * .10, K.DIRSEK, .0530 * k, .0500 * k)); A.ekle(kapsul(K.DIRSEK, K.DIRSEK + K.ND * .19, .0500 * k, .0400 * k), .03); return A.kabart(lambda x, y, z: .0018 * np.sin(z * 210 + 3 * gurultu(x, y, z, 9, 7, 2)) + .0025 * gurultu(x, y, z, 24, 8, 2))
        V, F = s.alan('kolici', kol, yap=s.yapi)
        for t, sg in (('R', 1), ('L', -1)): P = V * [sg, 1, 1]; s.parca('kolici' + t, P, F if sg > 0 else F[:, ::-1], agirlik(P), 'zincir', np.c_[np.arctan2(V[:, 1], V[:, 0] - .35) * .05, V[:, 2]], kir=.35, asinma=.3)
        o, uv = ag.yuzey('boyunic', lambda u, v: (math.sin(u * 2 * math.pi) * .0700, math.cos(u * 2 * math.pi) * .0730 - .004, 1.470 + .150 * v), 40, 12, s.kol, cu=True); _disa(o); M.giydir(o, 'yun', renk=(.020, .017, .014), uv=uv * [.45, .15], kir=.2, **s.mk); o.name = f'{s.ad}_boyunic'; s.N['boyunic'] = o; s.bagla(o, PL._boy(np.array([v.co[:] for v in o.data.vertices])))

    def ustluk(s):
        """Kalçada biten, önü arkası yırtmaçlı armalı üstlük"""
        n = s.y['en']; oy = ayna(elips((.246 * n, -.010, 1.340), (.096, .20, .150)))
        def kur():
            A = s._ustluk_alani().kopya(); ic = A.kopya().sis(-s.kal); A.cikar(oy); A.cikar(elips((0, .008, 1.484), (.086, .086, .074))); A.cikar((lambda x, y, z: z - (.775 + .010 * gurultu(x, y, z * 0, 26, 3, 2) + .006 * gurultu(x, y, z * 0, 120, 4, 2)), v3(-9, -9, -9), v3(9, 9, .86)))
            A.cikar((lambda x, y, z: np.maximum(np.abs(x) - .004 - .16 * np.clip(.965 - z, 0, 1), z - .965), v3(-.06, -9, .5), v3(.06, 9, .98))); return A.kabuk(ic)
        V, F = s.alan('ustluk_at', kur); x, y, z = V.T; C = np.repeat(s.renk[None], len(V), 0); al, ko = K.kule(x, z - 1.250, 1.18); on = y > .02; C[al & on] = K.ALTIN; C[ko & on] = s.renk * .35
        ken = np.abs(z - .800 - .010 * gurultu(x, y, z * 0, 26, 3, 2)) < .0055; kd = oy[0](x, y, z); C[ken | ((np.abs(kd - .011) < .0035) & (z > 1.2))] = K.ALTIN * .8; s.parca('ustluk', V, F, s.etek_ag(V), 'yun', K.uv_gov(V, F), renk=tuple(s.renk), ozn=C, kir=.38, asinma=.30)

    def migfer(s): s.siperli()


class Komutan(Atli):
    """Altın kakmalı tam plaka, tuğlu siperli miğfer, uzun armalı pelerin, flamalı mızrak"""
    sus = 1
    def ustluk(s): s.gogus()
    def kemer(s): s.etek_plaka(); s.dizlik(); s.boyunluk(); s.omuzluk(); s.pelerin_at(1.2); s.kusak()

    def kusak(s):
        """Belde takım renginde ipek kuşak, solda sarkan iki ucu"""
        n, gb = s.y['en'], s.y['gobek']
        def f(u, v): a = u * 2 * math.pi; e = .0060 * math.sin(v * math.pi) + .0022 * math.sin(v * 16 + 2 * math.sin(a * 3)); return math.sin(a) * (.1640 * n + gb + e), math.cos(a) * (.1390 + gb + e), 1.092 - .050 * v - .008 * math.sin(a + .6)
        for ad, fn, nu, nv, cu, uvk in (('kusak0', f, 130, 14, True, [.95, .05]), ('kusak1', lambda u, v: (-.150 * n - .012 * v + (u - .5) * (.040 + .025 * v), .085 + .018 * math.sin(u * 7 + v * 4) + .010 * v, 1.055 - .24 * v), 12, 30, False, [.06, .24]), ('kusak2', lambda u, v: (-.128 * n + .020 * v + (u - .5) * (.036 + .025 * v), .108 + .016 * math.sin(u * 7 + v * 5 + 1) + .012 * v, 1.055 - .19 * v), 12, 26, False, [.06, .19])):
            o, uv = ag.yuzey(ad, fn, nu, nv, s.kol, cu=cu, kalin=.0035); PL._disa(o); C = np.repeat(s.renk[None], len(uv), 0)
            if not cu: C[uv[:, 1] > .90] = K.ALTIN * .9
            o['iki_yuz'] = 1; o.data.attributes.new('boya', 'FLOAT_COLOR', 'POINT').data.foreach_set('color', np.c_[C, np.ones(len(C))].astype(np.float32).ravel()); M.giydir(o, 'yun', uv=uv * uvk, renk_ozn='boya', kir=.15, asinma=.2, **s.mk); s.tak(ad, o, 'pelvis')

    def migfer(s):
        s.siperli(tug=False); s.tug(sayi=15, boy=.46, geri=1.25)
        o, uv = ag.yuzey('tac', lambda u, v: (math.sin(u * 2 * math.pi) * (.1075 + .0035) * .915, math.cos(u * 2 * math.pi) * (.1075 + .0035) * 1.09, .046 + v * (.014 + .018 * max(0, math.cos(u * 2 * math.pi * 10)) ** 2)), 200, 8, s.kol, cu=True, sil=lambda u, v: abs((u * 360 + 180) % 360 - 180) < 40, kalin=.003, mat=PL.MG); PL._disa(o); o['iki_yuz'] = 1; s._maden('tac', o, uv * [.62, .03], 'migfer', 'pirinc', asinma=.5)

    def kilic(s, t='R'):
        """Şövalye mızrağı: dişbudak sap, huni balçak, yaprak uç, takım renginde flama"""
        KM = s._el_mat(t); kr = v3(.40, .33, .22)
        def sp(u, v): z = .78 - v * 2.90; r = np.interp(z, [-2.12, -1.0, -.10, .12, .30, .78], [.0120, .0165, .0205, .0150, .0205, .0165]); return math.cos(u * 2 * math.pi) * r, math.sin(u * 2 * math.pi) * r, z
        o, uv = ag.yuzey('sap', sp, 22, 240, s.kol, cu=True, mat=KM); _disa(o); C = np.where((((uv[:, 0] + uv[:, 1] * 9) % 1) < .42)[:, None], s.renk, kr * .9); C[(uv[:, 1] > .24) & (uv[:, 1] < .32)] = (.05, .024, .012); o.data.attributes.new('boya', 'FLOAT_COLOR', 'POINT').data.foreach_set('color', np.c_[C, np.ones(len(C))].astype(np.float32).ravel()); s._maden('mizrak', o, uv * [.11, 2.9], 'esya' + t, 'boya', renk_ozn='boya', asinma=.45, kir=.3)
        o, uv, b = ag.donel('huni', [(.0205, -.165), (.030, -.150), (.056, -.118), (.082, -.080), (.090, -.070), (.086, -.066), (.050, -.100), (.020, -.128)], s.kol, n=72, mat=KM, bic=lambda a, t_, x, y, z: (x * (1 + .030 * abs(math.cos(a * 6))), y * (1 + .030 * abs(math.cos(a * 6))), z)); s._maden('balcak', _disa(o), uv * b, 'esya' + t, 'celik', asinma=.4); o['iki_yuz'] = 1
        for i, (z, r) in enumerate(((-.168, .0245), (.150, .0215), (.775, .0205), (-2.06, .0165))): o, uv, b = ag.donel('bilezik', [(r - .006, z - .014), (r, z - .008), (r + .0025, z), (r, z + .008), (r - .006, z + .014)], s.kol, n=28, mat=KM); s._maden(f'bilezik{i}', _disa(o), uv * b, 'esya' + t)
        def uc(u, v): a = u * 2 * math.pi; w = np.interp(v, [0, .10, .30, .55, 1], [.012, .013, .034, .027, .0006]); x, q = math.cos(a), math.sin(a); return x * w, math.copysign(abs(q) ** 1.3, q) * np.interp(v, [0, .12, .30, 1], [.012, .011, .0068, .0005]), -2.08 - v * .30
        o, uv = ag.yuzey('uc', uc, 44, 60, s.kol, cu=True, mat=KM); s._maden('mizrakuc', _disa(o), uv * [.12, .30], 'esya' + t, 'celik', asinma=.35, kir=.1)
        def fl(u, v): L = .52 * u; g = .150 * (1 - u) + .004; cat = .5 + (v - .5) * 1; return .014 + L, .020 * math.sin(u * 9 + v * 1.2) * u ** .6, -1.72 - (cat - .5) * 2 * g - .10 * u * u
        o, uv = ag.yuzey('flama', fl, 60, 30, s.kol, kalin=.0022, mat=KM); C = np.repeat(s.renk[None], len(uv), 0); u, v = uv.T; C[(np.abs(v - .5) > .42) | (u < .05)] = K.ALTIN * .9; a, k = K.kule((v - .5) * .30, -(u * .52 - .13), .85); C[a] = K.ALTIN; C[k] = s.renk * .35; o['iki_yuz'] = 1; o.data.attributes.new('boya', 'FLOAT_COLOR', 'POINT').data.foreach_set('color', np.c_[C, np.ones(len(C))].astype(np.float32).ravel()); s._maden('flama', o, uv * [.5, .3], 'esya' + t, 'yun', renk_ozn='boya', kir=.3, asinma=.3)


_disa = PL._disa


class Takim:
    def __init__(s, ad, kol, binici, at): s.ad, s.kol, s.b, s.at = ad, kol, binici, at
    def nesneler(s): return [o for o in s.kol.objects if o.type in ('MESH', 'CURVES')]


def kur(tur, kol, renk='kirmizi', vox=.0032):
    kom = tur == 'commander'; at = Koyan(tur, kol, K.TAKIM[renk], int(kom), 2 if kom else 1); at.at(); at.ortu(.66 if kom else .78, 1.12 if kom else 1.0); at.eyer(); at.dizgin()
    if kom: at.alinzirhi()
    b = (Komutan if kom else Atli)(tur, kol, takim=renk, vox=vox, bas_vox=.0020, sac=False, yuz='usta', yapi='orta' if not kom else 'iri', tohum=7 if kom else 4)
    for k in [k for k in b.N if k.startswith('bas_')]: o = b.N.pop(k); bpy.data.objects.remove(o)
    return Takim(tur, kol, b, at)


# ================================================================ birleşik poz
def at_ici(W): return W['at'] @ _m4(None, -H.EKLEM['at'][1])


def matrisler(ap, bp, kok=None):
    """At pozu + binici pozu → kemik başına deri matrisi (dinlenme → dünya). kok: verilirse binici attan ayrıdır (düşüş)"""
    W = H.at_coz(ap); S = {k: W[k] @ _m4(None, -H.EKLEM[k][1]) for k in AAD}; T = (at_ici(W) @ _m4(None, OTUR)) if kok is None else kok; p = {**OTURUS, **bp}; pel, dz = p.pop('pel2', (0, 0, 0)), p.pop('dizgin', None); Q = K.coz(p)
    for k in AD: S[k] = T @ Q[k] @ _m4(None, -K.EK[k][1])
    c = v3(0, -.36, 1.10); S['pel2'] = S['cape'] @ _m4(None, c) @ _m4(don(*pel)) @ _m4(None, -c)
    el = (S['wrL'] @ np.r_[K.EK['esyaL'][1], 1])[:3] if dz is None else np.asarray(dz, float); S['dizgin'] = _m4(None, el - EL0); return S


class Canli:
    """Kurulu parçaların pozlanabilen kopyası (malzemeler aynı kalır)"""
    def __init__(s, T, kol):
        s.O = []; ob = [o for o in T.nesneler() if o.type == 'MESH']; no = {k: i for i, k in enumerate(KEMIK)}
        for o in ob:
            for m in o.modifiers:
                if m.type in ('ARMATURE', 'CORRECTIVE_SMOOTH'): m.show_viewport = m.show_render = False
        bpy.context.view_layer.update(); dg = bpy.context.evaluated_depsgraph_get()
        for o in ob:
            me = bpy.data.meshes.new_from_object(o.evaluated_get(dg), preserve_all_data_layers=True, depsgraph=dg); me.transform(o.matrix_world); n = len(me.vertices); P = np.empty(n * 3, np.float32); me.vertices.foreach_get('co', P); W = np.zeros((n, len(KEMIK)), np.float32); g = [no.get(x.name, -1) for x in o.vertex_groups]
            for i, v in enumerate(me.vertices):
                for e in v.groups:
                    if e.group < len(g) and g[e.group] >= 0: W[i, g[e.group]] += e.weight
            W /= np.maximum(W.sum(1, keepdims=True), 1e-9); kul = np.nonzero(W.any(0))[0]; q = bpy.data.objects.new('p_' + o.name, me); kol.objects.link(q); s.O.append((q, np.c_[P.reshape(-1, 3), np.ones(n)], W[:, kul], kul)); o.hide_render = True

    def poz(s, S, kay=(0, 0, 0)):
        A = np.stack([S[k] for k in KEMIK])
        for q, P, W, kul in s.O: Q = np.einsum('vk,kij,vj->vi', W, A[kul][:, :3], P) + np.asarray(kay); q.data.vertices.foreach_set('co', Q.astype(np.float32).ravel()); q.data.update()
