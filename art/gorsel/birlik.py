# Kule İttifakı — oyundaki üç piyade: kılıçlı (onaylanan asker), okçu (kapüşon, deri yelek, yay, okluk), paladin (iri, dizlik, omuzluk, pelerin).
#   birlik.kur('archer', kol) → Asker      Kurulan model VARLIK klasöründe saklanır, sonraki çağrı oradan yükler.
import math, os
import bpy
import numpy as np
from mathutils import Matrix, Vector
import ag, malzeme as M, asker as K, asker_bas as B
from alan import Alan, elips, kapsul, yarim, ayna, kutu, gurultu
from asker import v3, birim, ss, agirlik, AD, NO, EL_A, EL_F, EL_M, EL_G, OMUZ, KD, DIRSEK, ND

YAY_BOY = 1.36          # iki uç arası (m)


class Okcu(K.Asker):
    def zincir(s):      # aynı kesim, zincir yerine kısa kollu deri yelek
        def kur():
            A = s._zin_ham().kopya(); A.kabart(lambda x, y, z: -.0110 * ss(1.02, .95, z) * ss(.60, .67, z) + .0016 * (1 - 2 * np.abs(gurultu(x * 15, y * 15, z * 26, 1, 61, 2)))); ic = A.kopya().sis(-s.kal); A.kes(yarim((0, 0, .600), (0, 0, 1))); A.cikar(ayna(K._ote(OMUZ + KD * .150, KD))); A.cikar(elips((0, .010, 1.490), (.082, .082, .070))); return A.kabuk(ic)
        V, F = s.alan('yelek', kur); s.parca('zincir', V, F, s.etek_ag(V), 'deri', K.uv_gov(V, F), renk=(.078, .040, .021), kir=.35, asinma=.4)

    def kilic(s, t='R'): pass
    def kin(s): s.okluk()

    def migfer(s):
        def kur():
            A = Alan((-.27, -.25, 1.30), (.27, .22, 1.86), min(s.vox, .0026)); A.ekle(elips((0, -.014, 1.655), (.103, .122, .136))); A.ekle(kapsul((0, -.105, 1.700), (0, -.170, 1.640), .046, .020), .05); A.ekle(kapsul((0, -.022, 1.440), (0, -.018, 1.560), .100, .088), .04)
            A.ekle(elips((0, -.015, 1.415), (.205, .142, .066)), .035); A.ekle(kapsul((0, .060, 1.42), (0, .105, 1.345), .050, .028), .04)
            A.kabart(lambda x, y, z: .0052 * (1 - 2 * np.abs(gurultu(x * 9, y * 9, z * 24, 1, 71, 2))) * ss(1.70, 1.50, z) + .0022 * np.sin(np.arctan2(x, y + .02) * 9 + z * 40) * ss(1.60, 1.44, z)); ic = A.kopya().sis(-max(.0052, s.kal))
            A.cikar(elips((0, .150, 1.628), (.0685, .118, .100)), .006); A.kes(yarim((0, 0, 1.352), (0, 0, 1)), .002); return A.kabuk(ic)
        V, F = s.alan('kapuson', kur); x, y, z = V.T; W = agirlik(V); W[z > 1.60] = 0; W[z > 1.60, NO['head']] = 1; kol = np.zeros(len(V), bool); s.parca('kubbe', V, F, W, 'yun', np.c_[np.arctan2(x, y + .02) * .13, z], renk=(.062, .066, .034), kir=.4, asinma=.3)

    def kalkan(s):
        """Kiraz ağacından tek parça yay: ekseni eldeki silah ekseni; kiriş dinlenmede askere dönük"""
        m, f, a = EL_M * [-1, 1, 1], EL_G * [-1, 1, 1], None; a = birim(EL_A * [-1, 1, 1] - f * (EL_G @ EL_A)); g = K.EK['esyaL'][1]; L = YAY_BOY / 2; KR = s.KR = g - a * .165          # a: kol boyunca ileri; kiriş geride
        P = [g + f * L * t + a * (.020 - .185 * abs(t) ** 2.1 + .030 * max(0, abs(t) - .86) / .14) for t in np.linspace(-1, 1, 41)]; r = [.0060 + .0085 * (1 - abs(t) ** 1.6) for t in np.linspace(-1, 1, 41)]
        o, uv = ag.boru('yay', [tuple(p) for p in P], r, s.kol, n=14, alt=1); s._maden('yay', o, uv, 'esyaL', 'ahsap', renk=(.115, .048, .020), kir=.2)
        o, uv = ag.boru('yay_sap', [tuple(g + f * z + a * .020) for z in np.linspace(-.058, .058, 9)], .0162, s.kol, n=18, alt=2); s._maden('yay_sap', o, uv, 'esyaL', 'deri', renk=(.045, .020, .012))
        for i, j in ((0, 1), (40, -1)): o, uv = ag.boru('yay_uc', [tuple(P[i]), tuple(P[i] + f * j * .012), tuple(P[i] + f * j * .030)], [.0082, .0085, .0070], s.kol, n=10, alt=2); s._maden(f'yay_uc{i}', o, uv, 'esyaL', 'kemik')
        # kiriş: uçlar yayda, orta nokta 'kiris' kemiğinde (okçuya özgü ek kemik; ağırlık dışa aktarırken verilir)
        o, uv = ag.boru('kiris', [tuple(P[1])] + [tuple(P[1] + (KR - P[1]) * t) for t in (.25, .5, .75)] + [tuple(KR)] + [tuple(KR + (P[39] - KR) * t) for t in (.25, .5, .75)] + [tuple(P[39])], .0022, s.kol, n=6, alt=1); s._maden('kiris', o, uv, 'esyaL', 'yun', renk=(.42, .36, .25))
        s.okcizgi(KR, a)

    def okcizgi(s, geri, yon, ad='ok'):
        """Yaydaki ok: gez 'geri' noktasında, uç 'yon' yönünde"""
        geri, yon = np.asarray(geri, float), birim(yon); BOY = .74; o, uv = ag.boru(ad, [tuple(geri), tuple(geri + yon * BOY)], .0042, s.kol, n=8, alt=4); s._maden(ad, o, uv, 'esyaL', 'ahsap', renk=(.36, .24, .13))
        o, uv, b = ag.donel(ad + '_uc', [(.0045, 0), (.0095, .012), (.0060, .034), (.0004, .062)], s.kol, n=12, mat=Matrix.Translation(geri + yon * BOY) @ Vector(yon).to_track_quat('Z', 'Y').to_matrix().to_4x4()); s._maden(ad + '_uc', o, uv, 'esyaL', 'celik')
        yan = birim(np.cross(yon, v3(.3, .2, 1)))
        for i in range(3):
            q = K._eksen(yon, i * 2 * math.pi / 3) @ yan
            o, uv = ag.yuzey(ad + f'_tuy{i}', lambda u, v, q=q: tuple(geri + yon * (.020 + .115 * v) + q * (.003 + u * .016 * math.sin(math.pi * min(1, .12 + v * .88)) ** .6)), 4, 12, s.kol, kalin=.0010); s._maden(ad + f'_tuy{i}', o, uv, 'esyaL', 'yun', renk=(.55, .52, .46))

    def okluk(s):
        """Sağ kalçada, geriye yatık deri okluk ve içindeki oklar"""
        n = s.y['en']; T = Matrix.Translation((.205 * n, -.105, .960)) @ Matrix.Rotation(math.radians(-24), 4, 'X') @ Matrix.Rotation(math.radians(9), 4, 'Y')
        o, uv, b = ag.donel('okluk', [(.0, -.255), (.040, -.250), (.046, -.200), (.052, .0), (.058, .185), (.061, .200), (.055, .203), (.048, .150)], s.kol, n=44, nv=60, sy=.72, mat=T); s._deri(o, uv * b, 'okluk', (.070, .031, .015), etek=.5, kat=True)
        for i, z in enumerate((-.190, .020, .175)): o, uv = s.serit('ok_kusak', [tuple(T @ Vector((math.cos(w) * (.0505 + .030 * (z + .19)), math.sin(w) * .72 * (.0520 + .030 * (z + .19)), z))) for w in np.linspace(0, 2 * math.pi, 41)], tuple((T.to_3x3() @ Vector((0, 0, 1)))[:]), .020); s._deri(o, uv, f'ok_kusak{i}', (.035, .016, .010), etek=.5, kat=True)
        r = np.random.default_rng(4); KB = np.repeat(agirlik(np.array([[.205, -.105, .96]]), .5), 1, 0); yon = np.array((T.to_3x3() @ Vector((0, 0, 1)))[:])
        for i in range(7):
            w = i * 2.4; q = .034 * math.sqrt(i / 7); bas = np.array((T @ Vector((math.cos(w) * q, math.sin(w) * q * .7, .02)))[:]); y = birim(yon + r.normal(0, .03, 3)); uc = bas + y * (.330 + r.uniform(-.02, .02)); o, uv = ag.boru('dok', [tuple(bas), tuple(uc)], .0042, s.kol, n=6, alt=2); s._deri(o, uv, f'dok{i}', (.36, .24, .13), etek=.5, kat=True); yan = birim(np.cross(y, v3(1, .2, 0)))
            for j in range(3):
                k = K._eksen(y, j * 2 * math.pi / 3 + i) @ yan
                o, uv = ag.yuzey('dtuy', lambda u, v, k=k: tuple(uc - y * (.012 + .100 * v) + k * (.003 + u * .015 * math.sin(math.pi * min(1, .12 + v * .88)) ** .6)), 3, 8, s.kol, kalin=.0010); M.giydir(o, 'yun', uv=uv, renk=(.52, .49, .43) if i % 3 else (.23, .035, .025)); o.name = f'{s.ad}_dtuy{i}{j}'; s.N[f'dtuy{i}{j}'] = o; s.bagla(o, np.repeat(KB, len(o.data.vertices), 0))


class Paladin(K.Asker):
    def kemer(s):
        super().kemer(); s.dizlik(); s.omuzluk(); s.pelerin()

    def omuzluk(s):
        """Üst üste binen üç dövme çelik yaprak"""
        k = s.y['kas']
        for t, sg in (('R', 1), ('L', -1)):
            for i in range(3):
                def f(u, v, i=i):
                    a = math.radians(-112 + 224 * u); q = -.052 + i * .046 + v * .066; r = (.0835 - .004 * i + .010 * v) * k + .006 * math.sin(v * math.pi) + (.012 if i == 0 else 0) * v; tepe = .040 * (1 - v) ** 2 if i == 0 else 0
                    n = -K.birim(np.cross(KD, v3(0, 1, 0))); n = n if n[2] > 0 else -n; p = OMUZ + KD * q + (n * math.cos(a) + v3(0, 1, 0) * math.sin(a)) * (r - tepe); return p[0] * sg, p[1], p[2]
                o, uv = ag.yuzey('omuzluk', f, 44, 12, s.kol, kalin=.0030); M.giydir(o, 'celik_dovme', uv=uv * [.26, .066], **{**dict(asinma=.6, kir=.25), **s.mk}); o.name = f'{s.ad}_omuzluk{i}{t}'; s.N[f'omuzluk{i}{t}'] = o; o['iki_yuz'] = 1; W = np.zeros((len(o.data.vertices), len(AD)), np.float32); W[:, NO['cl' + t]] = (.75, .35, .10)[i]; W[:, NO['omz' + t]] = 1 - (.75, .35, .10)[i]; s.bagla(o, W)

    def pelerin(s):
        n = s.y['en']; r_ = np.random.default_rng(3).random(6) * 6.28
        def f(u, v):
            a = (u - .5) * 2; g = (.150 + .115 * v ** .8) * n; z = 1.432 - .040 * abs(a) ** 2 - v * (1.03 - .02 * math.cos(a * 3)); kv = (.010 + .030 * v) * math.sin(a * 9.5 + r_[0] + .9 * math.sin(a * 4 + r_[1])) + .012 * v * math.sin(a * 21 + r_[2]); y = -.128 * (1 - .55 * a * a * (1 - v) ** 2) - .080 * v ** .7 - s.y['gobek'] * .3 + kv * (1 - .5 * abs(a)); return a * g, y + (.095 * abs(a) ** 3) * (1 - v) ** 1.5, z
        o, uv = ag.yuzey('pelerin', f, 150, 160, s.kol, kalin=.0045); P = np.array([v.co[:] for v in o.data.vertices]); C = np.repeat((s.renk * .80)[None], len(P), 0); ken = (P[:, 2] < 1.432 - 1.03 + .030) | (np.abs(P[:, 0]) > (.150 + .115 * np.clip((1.43 - P[:, 2]) / 1.03, 0, 1) ** .8) * n * .955); C[ken] = K.ALTIN
        o.data.attributes.new('boya', 'FLOAT_COLOR', 'POINT').data.foreach_set('color', np.c_[C, np.ones(len(C))].astype(np.float32).ravel()); M.giydir(o, 'yun', uv=uv * [.52, 1.03], renk_ozn='boya', kir=.45, asinma=.4, **s.mk); o.name = f'{s.ad}_pelerin'; s.N['pelerin'] = o; t = ss(1.36, 1.20, P[:, 2])[:, None]; W = agirlik(np.c_[P[:, 0], P[:, 1], np.full(len(P), 1.36)]) * (1 - t); W[:, NO['cape']] += t[:, 0]; s.bagla(o, W)


TUR = {'soldier': (K.Asker, dict(yuz='usta', yapi='orta')), 'archer': (Okcu, dict(yuz='genc', yapi='ince', tohum=3)), 'paladin': (Paladin, dict(yuz='yarali', yapi='iri', tohum=6))}
KISI = {'soldier': 'kirmizi'}          # onaylanan modelin dosyası


def kur(tur, kol, yeni=False):
    yol = os.path.join(K.VARLIK, KISI.get(tur, 'oyun_' + tur) + '.blend')
    if os.path.exists(yol) and not yeni: a = K.Asker.yukle(yol, tur, kol); a.renk = np.array(K.TAKIM['kirmizi']); return a
    snf, ay = TUR[tur]; a = snf(tur, kol, takim='kirmizi', vox=.0028, bas_vox=.0012, sac=True, **ay); a.kaydet(yol); a.uyluk_incelt(); return a
