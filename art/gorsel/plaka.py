# Kule İttifakı — plaka zırh (Ajan 8): siperli miğfer, göğüslük, boyunluk, omuzluk, kol, eldiven, bacak, demir ayak; öteki miğferler ve gövde çeşitleri.
# Hepsi asker.py'nin ölçüsünde (gerçek metre, ön +Y, sağ +X) ve onun kemiklerine bağlı. Parça bir kez sağ yan için yazılır, sola aynalanır.
#
#   class Sovalye(Plakali, …)      zırhlı beden: paladin, atlı ve komutan bundan türer
#   sus = 1                        kenarlar ve göğüs altın kakma (yalnız komutan)
import math
import bpy
import numpy as np
from mathutils import Matrix, Vector
import ag, malzeme as M, asker as K, asker_bas as B, birlik as BL
from alan import Alan, elips, kapsul, yarim, ayna, kutu, gurultu
from at import egri
from asker import v3, birim, ss, agirlik, AD, NO, EL_A, EL_F, EL_M, OMUZ, KD, DIRSEK, ND, BILEK, _ote

MG = Matrix.Translation(Vector(B.BAS_YER) + Vector((0, -.012, .152))) @ Matrix.Rotation(math.radians(3), 4, 'X')          # miğferin oturduğu yer
R_ = math.radians


def _disa(o, mer=None):
    """Yüzler dışa baksın: ağın ortasından uzağa"""
    me = o.data; n = len(me.polygons); C, N = np.empty(n * 3, np.float32), np.empty(n * 3, np.float32); me.polygons.foreach_get('center', C); me.polygons.foreach_get('normal', N); C, N = C.reshape(-1, 3), N.reshape(-1, 3); mer = C.mean(0) if mer is None else np.asarray(mer)
    if ((C - mer) * N).sum() < 0: me.flip_normals()
    return o


def dilim(P0, P1, on, r):
    """Kol/bacak ekseni çevresinde yüzey: (açı derece, t) → nokta. on: 0 derecenin yönü"""
    P0, P1 = np.asarray(P0, float), np.asarray(P1, float); d = birim(P1 - P0); f = birim(on - d * (np.asarray(on, float) @ d)); g = np.cross(d, f)
    return lambda a, t: P0 + (P1 - P0) * t + (f * math.cos(R_(a)) + g * math.sin(R_(a))) * r(a, t)


def _boy(P):
    A = np.zeros((len(P), len(AD)), np.float32); t = ss(1.44, 1.53, P[:, 2]); A[:, NO['spine2']] = 1 - t; A[:, NO['neck']] = t * .75; A[:, NO['head']] = t * .25; return A


class Plakali(BL.Paladin):
    sus = 0

    # --- ortak araç
    def levha(s, ad, fn, nu, nv, W, uv=(.12, .12), mal='celik', kalin=.0026, altin=None, yanlar=(1, -1), kenar='', mer=None, sil=None, cu=False, renk=None, kr=.0024, **ayar):
        """fn(u, v) → sağ yandaki nokta. W: kemik adı (yan eki eklenir), {kemik: pay} ya da None (derinin ağırlığı). kenar: 'uUvV' harfleri, o kenara kıvrık boru"""
        if altin is not None: nu, nv = min(240, nu * 3), min(120, max(nv * 3, 24)); keskin = altin; altin = lambda u, v, a=.5 / nu, c=.5 / nv: sum(keskin(min(1, max(0, u + i * a)), min(1, max(0, v + j * c))) for i in (-1, 0, 1) for j in (-1, 0, 1)) / 9
        for sg in yanlar:
            t = '' if len(yanlar) == 1 and yanlar[0] == 1 and not (isinstance(W, str) and W[-1:] == '*') else 'R' if sg > 0 else 'L'; iki = len(yanlar) == 2; ek = t if iki else ''
            o, q = ag.yuzey(ad, lambda u, v: tuple(np.asarray(fn(u, v), float) * [sg, 1, 1]), nu, nv, s.kol, cu=cu, sil=sil); _disa(o, None if mer is None else np.asarray(mer) * [sg, 1, 1])
            if altin is not None: o.data.attributes.new('altin', 'FLOAT', 'POINT').data.foreach_set('value', np.array([altin(*x) for x in q], np.float32)); ayar['altin_ozn'] = 'altin'
            if kalin: m = o.modifiers.new('kalin', 'SOLIDIFY'); m.thickness = kalin; m.offset = -1
            M.giydir(o, mal, renk=renk, uv=q * list(uv), tohum=s.t, **{**dict(asinma=.5, kir=.28), **s.mk, **ayar}); o['iki_yuz'] = 1; o.name = f'{s.ad}_{ad}{ek}'; s.N[ad + ek] = o; s.bagla(o, s._agr(o, W, ek))
            for h in kenar:
                T = np.linspace(0, 1, (nu if h in 'vV' else nv) + 1); P = [fn(x, 0 if h == 'v' else 1) if h in 'vV' else fn(0 if h == 'u' else 1, x) for x in T]; c, q2 = ag.boru('k' + ad, [tuple(np.asarray(p, float) * [sg, 1, 1]) for p in P], kr, s.kol, n=8, alt=1)
                M.giydir(c, 'pirinc' if s.sus else 'celik', uv=q2, tohum=s.t, **{**dict(asinma=.5, kir=.25), **s.mk}); c.name = f'{s.ad}_k{ad}{h}{ek}'.replace(f'{h}{ek}', f'{"uUvV".index(h)}{ek}'); s.N[f'k{ad}{h}{ek}'] = c; s.bagla(c, s._agr(c, W, ek))

    def _agr(s, o, W, ek):
        P = np.array([v.co[:] for v in o.data.vertices])
        if W is None: return agirlik(P)
        if callable(W): return W(P, ek)
        A = np.zeros((len(P), len(AD)), np.float32)
        for k, w in ({W: 1.0} if isinstance(W, str) else W).items(): A[:, NO[k + ek if k + ek in NO else k]] += w
        return A

    def percin(s, ad, P, W, ek='', r=.0034, mal='pirinc'):
        for i, p in enumerate(P): q, uv = ag.kure('per', r, s.kol); q.matrix_world = Matrix.Translation(p); bpy.context.view_layer.update(); q.data.transform(q.matrix_world); q.matrix_world = Matrix(); M.giydir(q, mal, uv=uv, asinma=.5, kir=.25, **s.mk); q.name = f'{s.ad}_{ad}{i}{ek}'; s.N[f'{ad}{i}{ek}'] = q; s.bagla(q, s._agr(q, W, ek))

    # --- gövde
    def _gogus_alani(s):
        A = Alan((-.31, -.27, .98), (.31, .29, 1.52), min(s.vox, .0028)); n = s.y['en']; K.govde(A, s.y, .0325, boyun=False); A.ekle(elips((0, .034, 1.262), (.146 * n, .124, .160)), .045); A.ekle(elips((0, -.040, 1.250), (.150 * n, .110, .170)), .045)
        return A.kabart(lambda x, y, z: ss(.02, .07, y) * (.0125 * np.exp(-np.abs(x) / .020) * ss(1.44, 1.38, z)) - .0040 * np.exp(-(y / .0035) ** 2) * (np.abs(x) > .06) + .0055 * ss(1.085, 1.055, z))

    def gogus(s):
        n = s.y['en']; kol_oy, boy_oy = ayna(elips((.240 * n, -.008, 1.352), (.088, .20, .128))), elips((0, .010, 1.500), (.094, .100, .082))
        def kur(): A = s._gogus_alani(); ic = A.kopya().sis(-max(.0040, s.kal)); A.cikar(kol_oy); A.cikar(boy_oy); A.kes(yarim((0, 0, 1.050), (0, 0, 1))); return A.kabuk(ic)
        V, F = s.alan('gogus', kur, yap=s.yapi); x, y, z = V.T; k = np.minimum(np.minimum(np.abs(kol_oy[0](x, y, z)), np.abs(boy_oy[0](x, y, z))), np.abs(z - 1.050)); W = agirlik(V); W = np.where((z > 1.10)[:, None], 0, W); W[z > 1.10, NO['spine2']] = 1; ay = {}
        o = s.parca('gogus', V, F, W, 'celik', K.uv_gov(V, F), asinma=.45, kir=.25)
        if s.sus:
            def sus(x, z):
                al, ko = K.kule(x, z - 1.285, .92); X = np.abs(x); f = (z - 1.10) * 30; ic = (z < 1.218) & (z > 1.074); dal = ic & ((np.abs(X - .050 - .016 * np.sin(f)) < .0034) | (np.abs(X - .050 + .016 * np.sin(f)) < .0034)); return ((al & ~ko) | dal) * (y > .03)
            g = np.maximum(K.ornekle(sus, x, z, e=.0011), np.clip(.5 + (.0125 - k) / .0030, 0, 1)); g = np.maximum(g, np.clip(.5 + (.0018 - np.abs(k - .0205)) / .0030, 0, 1)); o.data.attributes.new('altin', 'FLOAT', 'POINT').data.foreach_set('value', np.clip(g, 0, 1).astype(np.float32)); o.data.materials.clear(); M.giydir(o, 'celik', uv=None, tohum=s.t, altin_ozn='altin', asinma=.35, kir=.15, **s.mk)

    def boyunluk(s, dar=1.0):          # dar: alt yakanın önü (üstlüğün altında kalsın)
        def f(u, v): a = u * 2 * math.pi; r = np.interp(v, [0, .24, .44, .72, .95, 1], [.128, .096, .083, .0765, .0745, .0775]) + .0022 * abs(math.sin(v * math.pi * 4)) ** 4; z = np.interp(v, [0, .24, .44, .72, .95, 1], [1.402, 1.428, 1.452, 1.495, 1.538, 1.544]); return math.sin(a) * r * 1.05 * (1 - (1 - dar) * ss(.40, .15, v)), -.006 + math.cos(a) * r * (1.0 + .06 * math.cos(a)) * (1 - (1 - dar) * ss(.40, .15, v)), z + .010 * math.cos(a) * (1 - v) * -1 - .012 * (1 - v) * abs(math.sin(a)) ** 2
        s.levha('boyunluk', f, 72, 26, lambda P, ek: _boy(P), (.55, .15), yanlar=(1,), cu=True, kenar='vV', altin=(lambda u, v: 1.0 if v < .16 or .50 < v < .56 else 0) if s.sus else None)

    def etek_plaka(s, n_=4):
        n = s.y['en']; gb = s.y['gobek']
        for i in range(n_):
            def f(u, v, i=i): a = u * 2 * math.pi; e = .0075 * i + .0100 * v; rx, ry = .1640 * n + gb + e + .010 * i, .1365 + gb + e + .008 * i; return math.sin(a) * rx, math.cos(a) * ry - .002, 1.062 - .031 * i - .047 * v - .010 * (1 - abs(math.sin(a))) ** 2 * (i + v)
            s.levha(f'etekplaka{i}', f, 96, 7, {'pelvis': .8, 'spine': .2} if i == 0 else 'pelvis', (.95, .045), yanlar=(1,), cu=True, kenar='V', altin=(lambda u, v: float(v > .66)) if s.sus else None)
        a_ = [(math.sin(w) * (.166 * n + gb + .012 * (n_ - 1)), math.cos(w) * (.140 + gb + .010 * (n_ - 1)), 0) for w in (0,)]

    # --- kol: pazu, dirseklik, ön kol
    def kolluk(s):
        k = s.y['kas']; dis = birim(v3(.8, 0, .6)); sus = s.sus
        s.levha('pazu', (lambda f: lambda u, v: f(-150 + 300 * u, v))(dilim(OMUZ + KD * .125, OMUZ + KD * .236, dis, lambda a, t: (.0590 - .0030 * t + .0025 * math.sin(t * math.pi)) * k + .004)), 40, 12, None, (.30, .11), kenar='vV', altin=(lambda u, v: float(v > .80 or abs(u - .5) < .035)) if sus else None)
        # dirseklik: çanak + dışa bakan yelpaze kanat
        c = DIRSEK + v3(0, -.004, 0); e = birim(KD + ND); arka = birim(v3(0, -1, 0) - e * e[1])
        s.levha('dirseklik', (lambda f: lambda u, v: f(-128 + 256 * u, v))(dilim(c - e * .058, c + e * .058, arka, lambda a, t: (.0560 * k + .004) + .0170 * math.cos((t - .5) * math.pi) ** 1.2 * max(0, math.cos(R_(a * .62))) + .0050 * math.exp(-((t - .5) / .05) ** 2))), 40, 18, {'sh': .5, 'el': .5}, (.24, .12), kenar='vV', altin=(lambda u, v: float(abs(v - .5) < .07 or v < .10 or v > .90)) if sus else None)
        yn = birim(np.cross(e, arka)); yn = yn if yn[0] > 0 else -yn
        def kanat(u, v): a = R_(-105 + 210 * u); r = .012 + .046 * v; return c + yn * (.0560 * k + .0125 + .010 * v * v) + (arka * math.cos(a) * .35 + arka * .25 * v + e * math.sin(a)) * r * (1 + .06 * math.cos(a * 7) * v)
        s.levha('kanat', kanat, 34, 8, {'sh': .5, 'el': .5}, (.12, .05), kenar='V', mer=c, altin=(lambda u, v: float(v > .80 or abs(math.sin(u * 22)) < .20)) if sus else None); s.percin('kanatper', [c * [q, 1, 1] + yn * [q, 1, 1] * (.0560 * k + .0150) for q in (1,)], {'sh': .5, 'el': .5}, 'R', .0085); s.percin('kanatper', [(c + yn * (.0560 * k + .0150)) * [-1, 1, 1]], {'sh': .5, 'el': .5}, 'L', .0085)
        r = lambda a, t: (np.interp(t, [0, .25, .75, 1], [.0610, .0625, .0500, .0475]) * (.35 + .65 * k)) + .0040 + .0016 * math.exp(-(((a + 180) % 360 - 180) / 9) ** 2)
        s.levha('onkol', (lambda f: lambda u, v: f(360 * u, v))(dilim(DIRSEK + ND * .052, DIRSEK + ND * .214, -EL_M, r)), 48, 20, None, (.33, .16), cu=True, kenar='vV', altin=(lambda u, v: float(v < .11 or v > .89 or ((u < .055 or u > .945) and .11 < v < .89) or (.17 < v < .83 and abs(abs((u + .5) % 1 - .5) - .115) < .012))) if sus else None)
        for sg, t in ((1, 'R'), (-1, 'L')): s.percin('onkolper', [(DIRSEK + ND * q + (EL_F * math.cos(w) + EL_M * math.sin(w)) * (r(90, (q - .052) / .162) + .001)) * [sg, 1, 1] for q in (.075, .190) for w in (.35, 2.8)], 'tw', t, .0036)

    def eller(s, tur, yuz, el):
        super().eller(tur, yuz, el); s.eldiven(el)

    def eldiven(s, el=('kapali', 'kapali')):
        """Deri eldivenin üstüne plaka: huni bilek, el sırtı, parmak başına iki yaprak. Yalnız kapalı el."""
        q = lambda x, y, z: BILEK + EL_M * x + EL_F * y + EL_A * z; te = math.tan(K.EGIK); G = v3(.027, 0, .100); sus = s.sus
        s.levha('huni', (lambda f: lambda u, v: f(360 * u, v))(dilim(BILEK - ND * .092, BILEK + ND * .010, -EL_M, lambda a, t: np.interp(t, [0, .35, .72, 1], [.0660, .0560, .0415, .0385]) + .0022 * math.cos(R_(a) * 8) * (1 - t) ** 2)), 56, 16, 'wr', (.34, .10), cu=True, kenar='v', altin=(lambda u, v: float(v < .20 or .62 < v < .70)) if sus else None)
        s.levha('elsirt', lambda u, v: q(-.0195 - .0050 * math.cos((u - .5) * math.pi) - .0045 * math.sin(v * math.pi) - .0030 * abs(math.sin(v * 3 * math.pi)) ** 6, (-.0425 + .085 * u) * (1.0 - .06 * v), .004 + .082 * v + te * (-.0425 + .085 * u) * v * .8), 26, 22, 'wr', (.09, .085), kenar='V', mer=q(.02, 0, .045), altin=(lambda u, v: float(v > .86 or abs(u - .5) < .05)) if sus else None)
        for i, (f, b) in enumerate(((.0315, .97), (.0105, 1.03), (-.0105, .99), (-.0310, .87))):
            rr = (.0101, .0104, .0100, .0088)[i] + .0032; Y = [np.array(p) + G + v3(0, f, f * te) for p in ((-.0275, 0, -.0060), (-.0180, 0, .0215 * b), (.0065, 0, .0285 * b), (.0250, 0, .0085))]
            for j in range(3):
                a, c = Y[j], Y[j + 1]; d = birim(c - a); dis = birim((a + c) / 2 - G - v3(0, f, f * te)); yan = birim(np.cross(d, dis)); a, c = a - d * .002, c + d * .0035
                def pf(u, v, a=a, c=c, dis=dis, yan=yan, rr=rr, j=j): w = R_(-86 + 172 * u); p = a + (c - a) * v + (dis * math.cos(w) + yan * math.sin(w)) * (rr + .0016 * v + .0010 * (j == 0)); return q(*p)
                s.levha(f'parmak{i}{j}', pf, 10, 5, 'wr', (.03, .02), kalin=.0014, mer=q(*((a + c) / 2 - dis * .01)))
        bp = [np.array(p) for p in ((.012, .033, .026), (.030, .046, .058), (.049, .041, .090), (.055, .018, .108))]
        for j in range(3):
            a, c = bp[j], bp[j + 1]; d = birim(c - a); dis = birim(v3(.55, .85, -.1) - d * (v3(.55, .85, -.1) @ d)); yan = birim(np.cross(d, dis)); r0 = (.0172, .0158, .0145)[j]
            s.levha(f'basparmak{j}', lambda u, v, a=a, c=c, dis=dis, yan=yan, r0=r0: q(*(a + (c - a) * (v * 1.1 - .05) + (dis * math.cos(R_(-82 + 164 * u)) + yan * math.sin(R_(-82 + 164 * u))) * (r0 + .001 * v))), 10, 5, 'wr', (.04, .03), kalin=.0014, mer=q(*((a + c) / 2 - dis * .01)))

    # --- bacak
    def cizme(s):
        """Baldırlık + demir ayak: dizden parmak ucuna plaka"""
        k = .6 + .4 * s.y['kas']; sus = s.sus
        def kur():
            A = Alan((.02, -.14, -.01), (.21, .27, .16), min(s.vox, .0025)); K.ayak_ekle(A, .0125); A.ekle(kapsul((.110, .10, .030), (.112, .205, .020), .040, .016), .02); A.kes(yarim((0, 0, .001), (0, 0, 1))); A.kes(yarim((0, 0, .128), (0, 0, -1)))
            return A.kabart(lambda x, y, z: ss(.004, .012, z) * (.0030 * (((y * 34 + .35 * np.abs(x - .110) * 34 * np.sign(y)) % 1.0) - .5) * ss(-.02, .02, y) + .0045 * np.exp(-np.abs(x - .110) / .010) * ss(.0, .05, y)))
        V, F = s.alan('demirayak', kur)
        for t, sg in (('R', 1), ('L', -1)): P = V * [sg, 1, 1]; s.parca('demirayak' + t, P, F if sg > 0 else F[:, ::-1], agirlik(P), 'celik', np.c_[V[:, 0], V[:, 1] + V[:, 2]], kir=.45, asinma=.55)
        r = lambda a, t: (np.interp(t, [0, .10, .30, .62, .90, 1], [.0700, .0665, .0735, .0610, .0500, .0555]) * k + .006) + .0060 * math.exp(-(((a + 180) % 360 - 180) / 10) ** 2) * (1 - .5 * t)
        ax = lambda t: v3(.1005 + .0075 * t, -.014 + .004 * t, .462 - .362 * t)
        def f(u, v): a = R_(360 * u); q = r(360 * u, v); return ax(v) + v3(math.sin(a) * q, math.cos(a) * q * 1.02, 0)
        s.levha('baldir', f, 56, 30, None, (.40, .36), cu=True, kenar='vV', altin=(lambda u, v: float(v < .07 or v > .93 or ((u < .035 or u > .965)) or (.13 < v < .87 and abs(abs((u + .5) % 1 - .5) - .085) < .009))) if sus else None)
        for t, sg in (('R', 1), ('L', -1)):
            s.percin('mentese', [ax(v) * [sg, 1, 1] + v3(sg * (r(90, v) + .001), 0, 0) for v in (.16, .82)], 'kn', t, .0050)
            c, uv = ag.boru('mahmuz', [(sg * .066, -.030, .098), (sg * .072, -.095, .102), (sg * .108, -.128, .106), (sg * .146, -.095, .102), (sg * .152, -.030, .098)], .0050, s.kol, n=8); M.giydir(c, 'pirinc', uv=uv, **s.mk); s.tak('mahmuz0' + t, c, 'an' + t); c, uv = ag.boru('mahmuz', [(sg * .108, -.126, .106), (sg * .108, -.158, .114), (sg * .108, -.180, .110)], [.0060, .0050, .0015], s.kol, n=8); M.giydir(c, 'pirinc', uv=uv, **s.mk); s.tak('mahmuz1' + t, c, 'an' + t)

    def dizlik(s):
        """Butluk + dizlik: diz çanağı, dış yanda yelpaze kanat, altta ve üstte ek yaprak"""
        k = .55 + .45 * s.y['kas']; sus = s.sus; ax = lambda z: v3(np.interp(z, [.5, .9], [.100, .090]), np.interp(z, [.5, .9], [.006, -.002]), z)
        def but(u, v): z = .815 - .255 * v; a = R_(-128 + 256 * u) + .25; q = np.interp(z, [.50, .60, .72, .82], [.0665, .0745, .0880, .0990]) * k + .0085 + .0050 * math.exp(-((a - .25) / .10) ** 2); return ax(z) + v3(math.sin(a) * q, math.cos(a) * q, .016 * math.cos(a) * (1 - v))
        s.levha('butluk', but, 48, 22, None, (.36, .26), kenar='vV', altin=(lambda u, v: float(v < .08 or v > .92 or abs(u - .46) < .020 or (.15 < v < .85 and abs(abs(u - .46) - .125) < .013))) if sus else None)
        def diz(u, v): t = v * 2 - 1; a = R_(-118 + 236 * u); q = .0680 * k + .0080 + .0200 * math.cos(t * 1.35) ** 1.3 * max(0, math.cos(a * .7)) + .0070 * math.exp(-abs(a) / .16) * (1 - t * t); return v3(.100, .006, .508) + v3(math.sin(a) * q, math.cos(a) * q, -t * .066)
        s.levha('dizcanak', diz, 44, 20, {'hip': .5, 'kn': .5}, (.28, .14), kenar='vV', altin=(lambda u, v: float(v < .10 or v > .90 or abs(v - .5) < .045)) if sus else None)
        for i, z in enumerate((.572, .444)):
            def ek(u, v, i=i, z=z): a = R_(-112 + 224 * u); q = .0690 * k + .0070 + .0030 * v + .0040 * math.exp(-abs(a) / .2); return v3(.100, .004, z) + v3(math.sin(a) * q, math.cos(a) * q, (.026 - .052 * v) + .008 * math.cos(a) * (1 if i == 0 else -1))
            s.levha(f'dizek{i}', ek, 40, 6, {'hip': .72, 'kn': .28} if i == 0 else {'hip': .28, 'kn': .72}, (.26, .05), kenar='v' if i == 0 else 'V')
        def kan(u, v): a = R_(-100 + 200 * u); q = .010 + .052 * v; return v3(.100 + .0680 * k + .0140 + .010 * v * v, .000 - .020 * v + -math.cos(a) * q * .75, .508 + math.sin(a) * q * (1 + .05 * math.cos(a * 6)))
        s.levha('dizkanat', kan, 32, 8, {'hip': .5, 'kn': .5}, (.12, .05), kenar='V', mer=v3(.1, 0, .508), altin=(lambda u, v: float(v > .80 or abs(math.sin(u * 22)) < .20)) if sus else None)
        for t, sg in (('R', 1), ('L', -1)): s.percin('dizper', [(sg * (.100 + .068 * k + .0165), -.004, .508)], {'hip': .5, 'kn': .5}, t, .0095)

    # --- omuz: dört yaprak, üstte yaka çıkıntısı
    def omuzluk(s):
        k = s.y['kas']; n = -birim(np.cross(KD, v3(0, 1, 0))); n = n if n[2] > 0 else -n; sus = s.sus; b = 1.05 if sus else 1.0
        for i in range(4):
            def f(u, v, i=i): a = R_(-124 + 248 * u); q = -.058 + i * .040 + v * .062; r = ((.0885 - .0035 * i + .0085 * v) * k + .0045 * math.sin(v * math.pi) + (.0040 if i == 0 else 0)) * b; tepe = .046 * (1 - v) ** 2 if i == 0 else 0; return OMUZ + KD * q + (n * math.cos(a) + v3(0, 1, 0) * math.sin(a)) * (r - tepe)
            w = (.78, .45, .18, .05)[i]; s.levha(f'omuzluk{i}', f, 52, 10, {'cl': w, 'omz': 1 - w}, (.30, .066), mal='celik', kenar='V', altin=(lambda u, v: float(v > .74)) if sus else None)
            for t, sg in (('R', 1), ('L', -1)): s.percin(f'ompercin{i}', [np.array(f(u, .86)) * [sg, 1, 1] + v3(0, 0, .0005) for u in (.10, .5, .90)], {'cl': w, 'omz': 1 - w}, t, .0042)

    # --- miğferler. Hepsi aynı yere oturur; cesit(ad) sonradan görünürlük kodu olur
    def _tak(s, ad, o, uv, mal, **ayar): return s._maden(ad, _disa(o), uv, 'migfer', mal, **ayar)

    def siperli(s, on='', tug=True, sus=None):
        """Sivri tepeli miğfer ve öne çıkık, göz yarıklı, nefes delikli siper"""
        sus = s.sus if sus is None else sus; pz = [-.128, -.095, -.050, .000, .040, .080, .112, .134, .146]; pr = [.0860, .0935, .1030, .1070, .1050, .0905, .0640, .0330, .0]; rk = lambda z: float(np.interp(z, pz, pr))
        prof = egri(np.c_[pr, pz], 6); prof[:, 0] = np.maximum(prof[:, 0], 0); t0 = np.r_[0, np.cumsum(np.hypot(*np.diff(prof, axis=0).T))]; t0 /= t0[-1]
        def kub(u, v): a = u * 2 * math.pi; r, z = np.interp(v, t0, prof[:, 0]), np.interp(v, t0, prof[:, 1]); x, y = math.sin(a) * r * .915, math.cos(a) * r * 1.09; k = math.exp(-(x / .0085) ** 2) * ss(.02, .07, z); return x, y - .012 * max(0, (z - .10) / .05), z + .0085 * k
        def yuz_ac(u, v): z = np.interp(v, t0, prof[:, 1]); a = abs((u * 360 + 180) % 360 - 180); return a < 60 and z < .034
        al = lambda u, v: float(abs(((u * 360 + 180) % 360) - 180) < 3.5 and v > .5) if sus else 0.0
        o, uv = ag.yuzey('kub', kub, 180, 90, s.kol, cu=True, sil=yuz_ac, mat=MG)
        if sus: o.data.attributes.new('altin', 'FLOAT', 'POINT').data.foreach_set('value', K.ornekle(np.vectorize(al), uv[:, 0], uv[:, 1], e=.0025).astype(np.float32))
        m = o.modifiers.new('kalin', 'SOLIDIFY'); m.thickness = .003; m.offset = -1; s._maden(on + 'kubbe', _disa(o), uv * [.62, .30], 'migfer', 'celik', asinma=.5, kir=.22, **(dict(altin_ozn='altin') if sus else {}))
        o, uv = ag.yuzey('astar', lambda u, v: tuple(np.array(kub(u, v)) * [.93, .93, .96]), 48, 30, s.kol, cu=True, sil=yuz_ac, mat=MG); s._maden(on + 'astar', o, uv, 'migfer', 'yun'); o.data.materials[0] = M.malzeme('yun', (.018, .014, .011)); o['iki_yuz'] = 1
        def sip(u, v):
            a = R_(-82 + 164 * u); z = .062 - .184 * v; b = math.exp(-(a / .62) ** 2); r = rk(z) + .0085; bur = .054 * b * math.exp(-((z + .056) / .044) ** 2) + .013 * b * ss(-.03, -.11, z); kat = .0055 * ss(.012, .006, z) + .0040 * math.exp(-((z - .0345) / .0045) ** 2); sr = .0050 * math.exp(-abs(a) / .06) * ss(.0, -.02, z)
            r = r + bur + kat + sr; x, y = math.sin(a) * r * .915, math.cos(a) * r * 1.09; return x, y, z - .010 * (1 - abs(math.sin(a))) * ss(-.08, -.12, z)
        def delik(u, v):
            a = -82 + 164 * u; z = .062 - .184 * v; A_ = abs(a)
            if 6 < A_ < 52 and .0160 < z < .0245: return True
            if 13 < A_ < 50 and -.090 < z < -.022:
                i = int((A_ - 13) // 6.2); return (A_ - 13) % 6.2 < 2.6 and abs(z + .056 + .004 * (i % 2)) < .024 - .0032 * abs(i - 2)
            return False
        o, uv = ag.yuzey('sip', sip, 188, 112, s.kol, sil=delik, mat=MG)
        if sus: o.data.attributes.new('altin', 'FLOAT', 'POINT').data.foreach_set('value', K.ornekle(lambda u, v: (v < .045) | (v > .955) | (u < .03) | (u > .97) | (np.abs((.062 - .184 * v) - .0095) < .0024) | (np.abs((.062 - .184 * v) - .0305) < .0022), uv[:, 0], uv[:, 1], e=.003).astype(np.float32))
        m = o.modifiers.new('kalin', 'SOLIDIFY'); m.thickness = .003; m.offset = -1; s._maden(on + 'siper', _disa(o, (0, -.1, 0)), uv * [.30, .19], 'migfer', 'celik', asinma=.55, kir=.22, **(dict(altin_ozn='altin') if sus else {})); o['iki_yuz'] = 1
        for sg in (1, -1): q, uv, b = ag.donel('mil', [(.0, .0085), (.008, .0080), (.0135, .0045), (.0150, 0)], s.kol, n=20, mat=MG @ Matrix.Translation((sg * .1015, .010, .036)) @ Matrix.Rotation(sg * math.pi / 2, 4, 'Y')); s._tak(on + f'mil{sg}', q, uv * b, 'pirinc')
        # alt kenar kuşağı
        o, uv = ag.yuzey('cember', lambda u, v: (math.sin(u * 2 * math.pi) * (rk(-.128 + .016 * v) + .0036) * .915, math.cos(u * 2 * math.pi) * (rk(-.128 + .016 * v) + .0036) * 1.09, -.130 + .016 * v), 90, 4, s.kol, cu=True, sil=lambda u, v: abs((u * 360 + 180) % 360 - 180) < 70, kalin=.003, mat=MG); s._maden(on + 'altkusak', o, uv * [.6, .016], 'migfer', 'pirinc' if sus else 'celik'); o['iki_yuz'] = 1
        if tug: s.tug(on)

    def tug(s, on='', sayi=11, boy=.34, geri=1.0, kaynak=(0, -.030, .142)):
        """Miğferin tepesinden geriye dökülen at kılı tuğ: takım renginde, uçları koyu"""
        import at as H
        q, uv, b = ag.donel('tugyuva', [(.0, .030), (.0070, .030), (.0085, .014), (.0135, .004), (.0150, -.006)], s.kol, n=18, mat=MG @ Matrix.Translation(kaynak)); s._tak(on + 'tugyuva', q, uv * b, 'pirinc'); r = np.random.default_rng(8)
        for i in range(sayi):
            w = (i / (sayi - 1) - .5) * 2; x = w * .030 + r.uniform(-.004, .004); d = r.uniform(.86, 1.1) * boy; k = np.array(kaynak) + [0, 0, .024]
            n = [k, k + v3(x * .35, -.010, .050), k + v3(x * .9, -.075 * geri, .070 - abs(w) * .015), k + v3(x * 1.4, -.140 * geri, .020 - abs(w) * .02), k + v3(x * 1.7, -.168 * geri, -.060 - .4 * (d - .3)), k + v3(x * 1.6, -.160 * geri, -.150 - (d - .3))]
            V, F, U = H.tutam(n, .0135, .0052, (0, .3, 1), .004, 300 + i, nu=7, nv=20); o = ag.koy(f'{s.ad}_tug{i}', V, F, s.kol, MG); t = U[:, 1] / max(1e-6, U[:, 1].max()); C = s.renk[None] * (1.0 - .0 * t)[:, None]; o.data.attributes.new('boya', 'FLOAT_COLOR', 'POINT').data.foreach_set('color', np.c_[C, np.ones(len(C))].astype(np.float32).ravel()); M.giydir(o, 'yun', uv=U, renk_ozn='boya', kir=.15, asinma=.1, **s.mk); s.tak(f'{on}tug{i}', o, 'migfer')

    def kova(s, on=''):
        """Tepesi yayvan büyük miğfer: önde pirinç haç kuşak, göz yarığı, solda sağda nefes delikleri"""
        pz = [-.140, -.100, -.040, .020, .070, .104, .124, .131]; pr = [.1080, .1075, .1085, .1080, .1010, .0830, .0450, .0]; prof = egri(np.c_[pr, pz], 6); prof[:, 0] = np.maximum(prof[:, 0], 0); t0 = np.r_[0, np.cumsum(np.hypot(*np.diff(prof, axis=0).T))]; t0 /= t0[-1]; rk = lambda z: float(np.interp(z, pz, pr))
        def f(u, v): a = u * 2 * math.pi; r, z = np.interp(v, t0, prof[:, 0]), np.interp(v, t0, prof[:, 1]); y = math.cos(a); return math.sin(a) * r * .915, y * r * (1.09 + .10 * max(0, y) ** 3 * ss(.06, -.02, z)), z - .012 * max(0, y) ** 2 * ss(-.05, -.14, z)
        def dl(u, v):
            a = (u * 360 + 180) % 360 - 180; z = np.interp(v, t0, prof[:, 1]); A_ = abs(a)
            if 5 < A_ < 50 and .013 < z < .022: return True
            return 14 < A_ < 46 and -.105 < z < -.035 and (A_ - 14) % 6.4 < 2.6 and ((z + .105) % .0165) < .0068
        o, uv = ag.yuzey('kova', f, 250, 130, s.kol, cu=True, sil=dl, mat=MG); m = o.modifiers.new('kalin', 'SOLIDIFY'); m.thickness = .003; m.offset = -1; s._maden(on + 'kubbe', _disa(o), uv * [.66, .32], 'migfer', 'celik', asinma=.55, kir=.3); o['iki_yuz'] = 1
        o, uv = ag.yuzey('astar', lambda u, v: tuple(np.array(f(u, v)) * [.93, .93, .96]), 48, 26, s.kol, cu=True, mat=MG); s._maden(on + 'astar', o, uv, 'migfer', 'yun'); o.data.materials[0] = M.malzeme('yun', (.018, .014, .011)); o['iki_yuz'] = 1
        def bant(ad, fn, nu, nv, uvk): c, uv = ag.yuzey(ad, fn, nu, nv, s.kol, mat=MG); m = c.modifiers.new('kalin', 'SOLIDIFY'); m.thickness = .0035; m.offset = 0; s._maden(on + ad, c, uv * uvk, 'migfer', 'pirinc', asinma=.6, kir=.3); c['iki_yuz'] = 1
        yz = lambda a, z, e=.0030: tuple(np.array(f((a / 360) % 1, float(np.interp(z, prof[:, 1], t0)))) * [1 + e / .1, 1 + e / .11, 1])
        bant('hac0', lambda u, v: yz((u - .5) * 11, .100 - .232 * v), 6, 50, [.02, .23]); bant('hac1', lambda u, v: yz(-62 + 124 * u, .031 + .011 * (v - .5)), 60, 4, [.24, .011]); bant('hac2', lambda u, v: yz(-62 + 124 * u, .0045 + .010 * (v - .5)), 60, 4, [.24, .010])
        for i in range(18): a = i * 20 + 10; q, uv = ag.kure('per', .0036, s.kol); q.matrix_world = MG @ Matrix.Translation(yz(a, .066, .001)); s._tak(on + f'per{i}', q, uv, 'pirinc')

    def sapka(s, on='', yukari=.022):
        """Demir şapka: yuvarlak tepe, geniş eğik siperlik, altından zincir enselik"""
        MG_ = MG @ Matrix.Translation((0, 0, yukari)) @ Matrix.Rotation(math.radians(5), 4, 'X')
        prof = [(.0, .118), (.030, .114), (.062, .098), (.088, .068), (.1010, .030), (.1035, .008), (.1070, -.002), (.128, -.013), (.152, -.030), (.166, -.043)]; o, uv, b = ag.donel('sapka', prof, s.kol, n=140, nv=80, mat=MG_, sx=.93, sy=1.08, bic=lambda a, t, x, y, z: (x, y, z + .010 * abs(math.sin(a)) ** 2 * (t > .6) * 0 + .0065 * math.exp(-(math.cos(a) / .10) ** 2) * (z > .02))); m = o.modifiers.new('kalin', 'SOLIDIFY'); m.thickness = .0030; m.offset = -1; s._maden(on + 'kubbe', _disa(o), uv * b, 'migfer', 'celik_dovme', asinma=.6, kir=.35); o['iki_yuz'] = 1
        o, uv, b = ag.donel('kenar', [(.1625, -.0425), (.1685, -.0440), (.1690, -.0475), (.1640, -.0480)], s.kol, n=110, nv=6, mat=MG_, sx=.93, sy=1.08); s._maden(on + 'alinlik', _disa(o), uv * b, 'migfer', 'celik', asinma=.6); o, uv, b = ag.donel('kusak', [(.1048, .004), (.1062, .012), (.1046, .022)], s.kol, n=110, nv=6, mat=MG_, sx=.93, sy=1.08); s._maden(on + 'kusak', _disa(o), uv * b, 'migfer', 'celik', asinma=.6)
        for i in range(14): a = i / 14 * 2 * math.pi; q, uv = ag.kure('per', .0036, s.kol); q.matrix_world = MG_ @ Matrix.Translation((math.cos(a) * .1062 * .93, math.sin(a) * .1062 * 1.08, .013)); s._tak(on + f'per{i}', q, uv, 'pirinc')

    def takke(s, on='', yukari=0.0, buyut=1.0):
        """Kapalı zincir başlığın (ya da kukuletanın) üstüne oturan yuvarlak demir takke"""
        o, uv, b = ag.donel('takke', [(.1045, -.004), (.1050, .012), (.1000, .046), (.0850, .082), (.0560, .108), (.0240, .120), (.0, .123)], s.kol, n=120, nv=70, mat=MG @ Matrix.Translation((0, 0, yukari)) @ Matrix.Scale(buyut, 4), sx=.91, sy=1.09); m = o.modifiers.new('kalin', 'SOLIDIFY'); m.thickness = .0028; m.offset = -1; s._maden(on + 'kubbe', _disa(o), uv * b, 'migfer', 'celik', asinma=.45, kir=.45); o['iki_yuz'] = 1
        o, uv, b = ag.donel('kenar', [(.1050, -.006), (.1075, .000), (.1068, .010)], s.kol, n=110, nv=6, mat=MG @ Matrix.Translation((0, 0, yukari)) @ Matrix.Scale(buyut, 4), sx=.91, sy=1.09); s._maden(on + 'alinlik', _disa(o), uv * b, 'migfer', 'celik', asinma=.6)

    def baslik(s, on=''):
        """Yüzü açıkta bırakan zincir başlık"""
        def kur():
            A = Alan((-.20, -.20, 1.36), (.20, .20, 1.84), min(s.vox, .0028)); A.ekle(elips((0, -.012, 1.665), (.0985, .118, .132))); A.ekle(kapsul((0, -.018, 1.44), (0, -.012, 1.60), .098, .092), .04); A.ekle(elips((0, -.012, 1.425), (.165, .125, .050)), .04); A.kabart(lambda x, y, z: .0030 * (1 - 2 * np.abs(gurultu(x * 12, y * 12, z * 26, 1, 71, 2))) * ss(1.62, 1.50, z)); ic = A.kopya().sis(-max(.0052, s.kal)); A.cikar(elips((0, .150, 1.640), (.0650, .118, .088)), .006); A.kes(yarim((0, 0, 1.385), (0, 0, 1)), .002); return A.kabuk(ic)
        V, F = s.alan('baslik', kur); x, y, z = V.T; W = agirlik(V); W[z > 1.60] = 0; W[z > 1.60, NO['head']] = 1; s.parca(on + 'baslik', V, F, W, 'zincir', np.c_[np.arctan2(x, y + .02) * .115, z], kir=.35, asinma=.3)
