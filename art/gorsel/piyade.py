# Kule İttifakı — piyadenin zırh çeşitleri (Ajan 8): her sınıfta üç başlık ve iki gövde tek modelde durur; oyunda birim başına biri görünür.
#   kur('soldier' | 'archer' | 'paladin', kol) → Asker      CESIT[tur][hücre] = görünürlük kodu
#   kod: 0 hep · 1..7 başlık maskesi (1 A, 2 B, 4 C) · 8 + (1 A, 2 B) gövde · 16 + (1, 2, 4) silah · 24 + (1, 2, 4) kalkan
import math
import bpy
import numpy as np
from mathutils import Matrix, Vector
import ag, malzeme as M, asker as K, birlik as BL, plaka as PL
from alan import Alan, elips, kapsul, yarim, ayna, gurultu
from asker import v3, birim, ss, agirlik, AD, NO

SILAH = dict(namlu=17, balcak=17, balta=18, gurz=20, kalkan=25, kalkanY=26, kalkanD=28)          # kılıç · balta · altı yapraklı topuz; düz üst kenarlı · yuvarlak · damla kalkan
CESIT = {
    'soldier': dict(migfer=1, enselik=1, migB=2, migC=4, baslik=6, ustluk=9, brig=10, **SILAH),            # burunluklu · demir şapka · takke; armalı üstlük · perçinli ceket
    'archer': dict(migfer=3, migB=2, migC=4, baslik=4, ustluk=9, brig=10),                        # kukuleta · kukuleta üstünde takke · demir şapka; üstlük · dikişli ceket
    'paladin': dict(migfer=5, siper=1, tug=1, migB=2, baslik=4, ustluk=9, gogus=10, **SILAH),              # siperli · kova · açık yüzlü; armalı üstlük · göğüslük
}


def kubbecik(P, N, r, dilim=7):
    """Bir ağda çok sayıda perçin başı: yarım küre → (V, F, nokta no)"""
    P, N = np.asarray(P, float), np.asarray(N, float); N = N / np.linalg.norm(N, axis=1)[:, None]; a = np.cross(N, [.31, .52, .79]); a /= np.linalg.norm(a, axis=1)[:, None]; b = np.cross(N, a); V, k = [P + N * r * .62], []
    for h, c in ((.45, .72), (0, 1.0)):
        for i in range(dilim): w = 2 * math.pi * i / dilim; V.append(P + N * r * h * .8 + (a * math.cos(w) + b * math.sin(w)) * r * c)
    V = np.stack(V, 1); n = V.shape[1]; F = []
    for i in range(dilim): j = (i + 1) % dilim; F += [(0, 1 + i, 1 + j), (1 + i, 1 + dilim + i, 1 + dilim + j), (1 + i, 1 + dilim + j, 1 + j)]
    F = (np.array(F)[None] + np.arange(len(P))[:, None, None] * n).reshape(-1, 3); return V.reshape(-1, 3), F, np.repeat(np.arange(len(P)), n)


class Ceket:
    """Üstlüğün yerine giyilen kısa gövde"""
    def brigandin(s, on='by_', dikis=False):
        """dikis=0: içten levhalı, perçin sıralı ceket · 1: baklava dikişli keten ceket. İkisi de takım renginde, kenarları deri"""
        n = s.y['en']; oy = ayna(elips((.246 * n, -.010, 1.340), (.096, .20, .150))); yk = elips((0, .008, 1.484), (.086, .086, .074)); alt = .800 if not dikis else .770; ADIM = .052
        def desen(x, y, z):
            a = np.arctan2(x, y) * np.interp(z, [.7, 1.0, 1.3], [.20, .155, .165])
            if dikis: p, q = (a + z) / .046, (a - z) / .046; return .0085 * (np.abs(np.sin(p * math.pi)) * np.abs(np.sin(q * math.pi))) ** .45 - .0030
            return .0034 * np.abs(np.sin((z - .012) / ADIM * math.pi)) ** .45 - .0020 + .0007 * gurultu(x, y, z, 30, 6, 2)
        def kur():
            A = s._ustluk_alani().kopya(); A.kabart(lambda x, y, z: desen(x, y, z) - .0030 * np.exp(-(x / .0028) ** 2) * (y > 0)); ic = A.kopya().sis(-max(.0060, s.kal)); A.cikar(oy); A.cikar(yk); A.cikar((lambda x, y, z: z - (alt + .004 * gurultu(x, y, z * 0, 20, 3, 2) + .030 * ss(.0, .16, np.abs(x))), v3(-9, -9, -9), v3(9, 9, .90)))
            for sg in (1, -1): A.cikar((lambda x, y, z, sg=sg: np.maximum(np.abs(x) - .0035 - .12 * np.clip(.93 - z, 0, 1), np.maximum(z - .93, -y * sg)), v3(-.1, -9, .5), v3(.1, 9, .95)))
            return A.kabuk(ic)
        V, F = s.alan('brig' + str(int(dikis)), kur, yap=s.yapi); x, y, z = V.T; C = np.repeat(s.renk[None], len(V), 0); alt_ = alt + .004 * gurultu(x, y, z * 0, 20, 3, 2) + .030 * ss(.0, .16, np.abs(x)); ken = np.max([.0085 - oy[0](x, y, z), (.0085 - yk[0](x, y, z)), .014 - (z - alt_), (.0070 - np.abs(x)) * (y > 0)], 0) > 0
        C[ken] = (.050, .024, .013); s.parca(on + 'brig', V, F, s.etek_ag(V), 'yun', K.uv_gov(V, F), renk=tuple(s.renk), ozn=C, kir=.42, asinma=.40)
        if dikis: return
        P, N = [], []
        for i in range(12):
            zz = .012 + ADIM * (16 + i); a = np.linspace(0, 2 * math.pi, 27)[:-1] + (i % 2) * math.pi / 26; q = s._cevre(np.full(len(a), zz), a, .0010); u = np.c_[np.sin(a), np.cos(a), 0 * a]; k = (oy[0](*q.T) > .016) & (yk[0](*q.T) > .016) & (np.abs(q[:, 0]) > .012) & (q[:, 2] > alt + .035); P += q[k].tolist(); N += u[k].tolist()
        V, F, no = kubbecik(P, N, .0050); o = ag.koy('brigper', V, F.tolist(), s.kol); M.giydir(o, 'pirinc', uv=V[:, :2], asinma=.5, kir=.3, **s.mk); o.name = f'{s.ad}_{on}brigper'; s.N[on + 'brigper'] = o; s.bagla(o, s.etek_ag(np.array(P))[no])

    def bicak(s):
        """Kemerin sağ önünde, kınında kısa bıçak"""
        a = math.radians(48); q = s._cevre(np.array([1.030]), np.array([a]), .020)[0]; Q = Matrix.Translation(q) @ Matrix.Rotation(-a, 4, 'Z') @ Matrix.Rotation(math.radians(-16), 4, 'Y') @ Matrix.Rotation(math.radians(6), 4, 'X')
        def kn(u, v): w = u * 2 * math.pi; e = .0185 - .0085 * v ** 1.5; c = math.sin(w); return math.copysign(abs(c) ** .85, c) * e, math.cos(w) * .0085, .020 - .235 * v
        o, uv = ag.yuzey('bkin', kn, 26, 40, s.kol, cu=True, mat=Q); s._deri(o, uv * [.09, .24], 'bkin', (.045, .021, .012), etek=.5, kat=True)
        o, uv, b = ag.donel('bsap', [(.0, .1500), (.0120, .1490), (.0155, .1420), (.0125, .1330), (.0098, .1180), (.0125, .0850), (.0100, .0420), (.0, .0400)], s.kol, n=26, sy=.80, mat=Q); s._deri(o, uv * b, 'bsap', (.120, .062, .030), etek=.5, kat=True)
        o, uv = ag.boru('bbalcak', [tuple(Q @ Vector((x, 0, z))) for x, z in ((-.034, .030), (0, .036), (.034, .030))], [.0050, .0062, .0050], s.kol, n=10, alt=3); s._deri(o, uv, 'bbalcak', (.30, .20, .08), etek=.5, kat=True); o.data.materials[0] = M.malzeme('pirinc', None, asinma=.5)


_ek = {k: getattr(PL.Plakali, k) for k in ('_tak', 'sapka', 'takke', 'baslik', 'kova', 'siperli', 'tug', 'levha', '_agr', 'percin')}


def _dar(s, ad, k=.93, tepe=1.735):
    """Başlığı kafa çevresinde daraltır (üstüne sac oturacak)"""
    o = s.N[ad]; me = o.data; P = np.empty(len(me.vertices) * 3, np.float32); me.vertices.foreach_get('co', P); P = P.reshape(-1, 3); w = ss(1.53, 1.60, P[:, 2])[:, None]; m = np.array([0, -.012]); P[:, :2] = P[:, :2] * (1 - w) + (m + (P[:, :2] - m) * k) * w; me.vertices.foreach_set('co', P.astype(np.float32).ravel()); me.update()
    if tepe:          # sacın altında kalan tepe yok: dışarı taşamaz
        import bmesh; bm = bmesh.new(); bm.from_mesh(me); bmesh.ops.delete(bm, geom=[v for v in bm.verts if v.co.z > tepe], context='VERTS'); bm.to_mesh(me); bm.free()


def _boya(o, C): o.data.attributes.new('boya', 'FLOAT_COLOR', 'POINT').data.foreach_set('color', np.c_[C, np.ones(len(C))].astype(np.float32).ravel())


class Donanim:
    """Yalnız görünüş: aynı elde, aynı boyda balta ve topuz; aynı kolda yuvarlak ve damla kalkan"""
    def kilic(s, t='R'):
        super().kilic(t); KM = s._el_mat(t) @ Matrix.Translation((0, 0, -.992)); e = 'esya' + t
        def sap(r): return [(r * .90, 1.150), (r * 1.12, 1.140), (r * 1.10, 1.110), (r * .92, 1.040), (r, .970), (r * .94, .800), (r * .90, .600), (r * .96, .440), (r * .90, .345), (0, .343)]
        o, uv, b = ag.donel('balta_sap', sap(.0165), s.kol, n=28, nv=90, sx=1.0, sy=.80, mat=KM); _boya(o, np.repeat(np.array([[.21, .125, .062]]), len(uv), 0)); s._maden('balta_sap', o, uv * b, e, 'boya', renk_ozn='boya', asinma=.45, kir=.4)
        def agiz(u, v):          # sakallı balta: dipte kovan, ağza doğru incelen ve açılan yüz
            a = u * 2 * math.pi; x = -.026 + .166 * v; k = max(0, (v - .16) / .84); ust, alt = .392 - .030 * k ** 1.6, .446 + .098 * k ** 1.35; m, h = (ust + alt) / 2, (alt - ust) / 2 * min(1, (v + .01) * 14) ** .5
            kal = np.interp(v, [0, .06, .16, .28, .60, .93, 1], [.012, .0215, .0205, .0105, .0060, .0038, .0004]); c, q = math.cos(a), math.sin(a); return x + .016 * k ** 4 * (1 - c * c), math.copysign(abs(q) ** .55, q) * kal, m + math.copysign(abs(c) ** .70, c) * h
        o, uv = ag.yuzey('balta_agiz', agiz, 48, 60, s.kol, cu=True, mat=KM); s._maden('balta_agiz', o, uv * [.22, .17], e, 'celik', asinma=.55, kir=.30)
        o, uv, b = ag.donel('gurz_sap', sap(.0140), s.kol, n=26, nv=90, mat=KM); _boya(o, np.repeat(np.array([[.095, .055, .030]]), len(uv), 0)); s._maden('gurz_sap', o, uv * b, e, 'boya', renk_ozn='boya', asinma=.35, kir=.4)
        o, uv, b = ag.donel('gurz_bas', [(0, .318), (.007, .322), (.0105, .336), (.0085, .348), (.0165, .360), (.0195, .372), (.0195, .456), (.0220, .462), (.0220, .474), (.0165, .482), (.0150, .505)], s.kol, n=28, mat=KM); s._maden('gurz_bas', o, uv * b, e, 'celik', asinma=.4, kir=.3)
        for i in range(6):
            w = i / 6 * 2 * math.pi; dx, dy = math.cos(w), math.sin(w)
            def yap(u, v, dx=dx, dy=dy): a = u * 2 * math.pi; z = .414 + .044 * math.cos(a) * (1 - .30 * v); r = .012 + .046 * v * (1 - .45 * abs(math.cos(a)) ** 3); y = math.sin(a) * (.0036 - .0014 * v); return dx * r - dy * y, dy * r + dx * y, z
            o, uv = ag.yuzey(f'gurz_yaprak{i}', yap, 20, 10, s.kol, cu=True, mat=KM); s._maden(f'gurz_yaprak{i}', o, uv * [.09, .04], e, 'celik', asinma=.55, kir=.25)

    def kalkan(s):
        super().kalkan()          # yeni kalkanlar asker.kalkan ile aynı yerde durur
        a_, m_, f_ = K.EL_A * [-1, 1, 1], K.EL_M * [-1, 1, 1], K.EL_F * [-1, 1, 1]; R_ = np.stack([a_, m_, f_], 1); R_[:, 0] *= np.sign(np.linalg.det(R_))
        KM = Matrix(K._m4(R_, (K.DIRSEK * .45 + K.BILEK * .55) * [-1, 1, 1] - m_ * .112)) @ Matrix.Rotation(math.radians(12), 4, 'Y') @ Matrix.Translation((0, 0, -.47 * .720)); T = s.renk; KR = np.array([.55, .50, .41]); G = .338
        def cember(ad, f, n, r=.0072): q = [f(k / n) for k in range(n)]; c, uv = ag.boru(ad, q + q[:1], r, s.kol, n=10, kapak=False, mat=KM, alt=2); s._maden(ad, c, uv, 'kalkanL', 'celik_dovme', asinma=.6)
        def gobek(ad, z, r, h, y0):
            o, uv, b = ag.donel(ad, [(r * 1.42, 0), (r * 1.40, .003), (r * 1.06, .005), (r * .98, .016), (r * .80, h * .72), (r * .42, h * .96), (0, h)], s.kol, n=40, nv=30, mat=KM @ Matrix.Translation((0, y0, z)) @ Matrix.Rotation(math.radians(90), 4, 'X')); s._maden(ad, o, uv * b, 'kalkanL', 'celik', asinma=.5, kir=.25)
        # yuvarlak: dikey tahtalar, dörde bölünmüş boya, demir göbek
        R = .292; der = lambda r2: .52 * r2 - .004
        def yv(u, v): a = u * 2 * math.pi; r = R * max(v, .004); x, z = r * math.sin(a), r * math.cos(a); return x, der(r * r) + .0016 * (abs(((x / .066) % 1) - .5) > .465), G + z
        o, uv = ag.yuzey('ky_tahta', yv, 200, 110, s.kol, cu=True, kalin=.011); P = np.array([q.co[:] for q in o.data.vertices]); x, z = P[:, 0], P[:, 2] - G; rr = np.hypot(x, z); C = np.where((x * z > 0)[:, None], T, KR); C[np.minimum(np.abs(x), np.abs(z)) < .0055] = T * .35; C[(rr > .252) & (rr < .262)] = T * .35; C[rr >= .262] = T
        _boya(o, C); o.matrix_world = KM; s._maden('ky_tahta', o, np.c_[P[:, 0], P[:, 2]], 'kalkanL', 'boya', renk_ozn='boya', asinma=.66, kir=.36); cember('ky_cember', lambda t: yv(t, 1), 40); gobek('ky_gobek', G, .046, .046, -.006)
        # damla: yuvarlak üst, uzun sivri alt
        W, H, U = .235, .96, .700
        def yari(v): return math.sqrt(max(0, 1 - ((.27 - v) / .27) ** 2)) if v < .27 else max(0, 1 - ((v - .27) / .73) ** 1.75)
        def dm(u, v): x = (2 * u - 1) * W * max(yari(v), .010); return x, .95 * x * x + .030 * (v - .38) ** 2 - .004, U - v * H
        o, uv = ag.yuzey('kd_tahta', dm, 150, 260, s.kol, kalin=.011); P = np.array([q.co[:] for q in o.data.vertices]); x, z = P[:, 0], P[:, 2]; al, ko = K.kule(x, z - .405, 1.55); v = (U - z) / H; ky = np.array([W * max(yari(min(max(k, 0), 1)), .01) for k in v]) - np.abs(x)
        C = np.repeat(T[None], len(P), 0); C[(z < .235) & (((z + np.abs(x) * .9) % .16) < .062)] = KR; C[al] = K.ALTIN; C[ko] = T * .5; C[(ky < .021) & (ky > .013)] = KR * .8; C[ky <= .013] = T * .55
        _boya(o, C); o.matrix_world = KM; s._maden('kd_tahta', o, np.c_[P[:, 0], P[:, 2]], 'kalkanL', 'boya', renk_ozn='boya', asinma=.62, kir=.36)
        cev = [dm(1, v) for v in np.linspace(.006, .995, 34)] + [dm(0, v) for v in np.linspace(.995, .006, 34)]; cember('kd_cember', lambda t: cev[int(t * len(cev))], len(cev))


class Kilicli(Donanim, K.Asker, Ceket):
    def migfer(s):
        super().migfer(); s.sapka('mb_'); s.takke('mc_'); s.baslik(); _dar(s, 'baslik')

    def kemer(s): s.brigandin(); super().kemer()


class Okcu(BL.Okcu, Ceket):
    def migfer(s):
        super().migfer(); s.takke('mb_', .008, 1.13); s.sapka('mc_'); s.baslik(); _dar(s, 'baslik'); o = s.N['baslik']; o.data.materials.clear(); M.giydir(o, 'yun', renk=(.40, .34, .24), kir=.45, asinma=.3, **s.mk)

    def kemer(s): s.brigandin(dikis=True); super().kemer(); s.bicak()


for _s in (Kilicli, Okcu):
    for _k, _f in _ek.items(): setattr(_s, _k, _f)
    _s.sus = 0


class Sovalye(Donanim, PL.Plakali):
    def kemer(s):
        s.gogus(); s.etek_plaka(); BL.Paladin.kemer(s); s.boyunluk(.74)

    def migfer(s): s.siperli(); s.kova('mb_'); s.baslik(); _dar(s, 'baslik', .885)


TUR = {'soldier': (Kilicli, dict(yuz='usta', yapi='orta')), 'archer': (Okcu, dict(yuz='genc', yapi='ince', tohum=3)), 'paladin': (Sovalye, dict(yuz='yarali', yapi='iri', tohum=6))}


def kur(tur, kol, vox=.0028, bas_vox=.0012):
    snf, ay = TUR[tur]; a = snf(tur, kol, takim='kirmizi', vox=vox, bas_vox=bas_vox, sac=True, **ay); a.uyluk_incelt(); return a
