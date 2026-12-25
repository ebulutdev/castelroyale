# Kule İttifakı — savaş alanı dekoru (Ajan 3): kuru ağaç, ip, asılı adamın torbası, karga, iskelet takımı, savaş artığı, kıyı takımı.
# Her parça tek nesnedir; tabanı z = 0, ölçüsü metredir (asker 1,75 m). Parça eklemek için: @parca('grup') def ad(k): … return [nesneler]
#   blender -b --factory-startup -P art/world/battlefield.py -- grup=kemik cikti=C:/…/savas_kemik.blend
import sys, os, math
BURA = os.path.dirname(os.path.abspath(__file__)); sys.path[:0] = [os.path.join(os.path.dirname(BURA), 'gorsel')]
import bpy, numpy as np
from mathutils import Matrix, Vector
import ag, malzeme as M
from alan import Alan, elips, kapsul, zincir_, kutu, yarim, ayna, gurultu
T = Matrix.Translation; R = lambda d, e: Matrix.Rotation(math.radians(d), 4, e)
KEMIK, MESE, KURU, IP, SAMAN = (.46, .385, .265), (.155, .100, .058), (.150, .128, .106), (.30, .215, .115), (.46, .335, .130)
PARCA = {}


def parca(grup):
    def sar(f): PARCA[f.__name__] = (grup, f); return f
    return sar


# ================================================================ araçlar
def tup(ad, P, r, k, n=8, kapak=True, bic=None):
    """Hızlı boru: P (m×3), r sayı ya da dizi. bic(açı, i) → yarıçap çarpanı"""
    P = np.asarray(P, float); m = len(P); r = np.broadcast_to(np.asarray(r, float), (m,)); t = np.gradient(P, axis=0); t /= np.linalg.norm(t, axis=1)[:, None] + 1e-12
    a = np.empty((m, 3)); u = np.cross(t[0], [0, 0, 1] if abs(t[0][2]) < .9 else [1, 0, 0]); a[0] = u / np.linalg.norm(u)
    for i in range(1, m): u = a[i - 1] - t[i] * (a[i - 1] @ t[i]); a[i] = u / (np.linalg.norm(u) + 1e-12)
    b = np.cross(t, a); w = np.arange(n) / n * 2 * math.pi; q = r[:, None] * (np.ones((m, n)) if bic is None else bic(w[None], np.arange(m)[:, None]))
    V = (P[:, None] + a[:, None] * (np.cos(w)[None] * q)[..., None] + b[:, None] * (np.sin(w)[None] * q)[..., None]).reshape(-1, 3); i, j = np.meshgrid(np.arange(m - 1), np.arange(n), indexing='ij'); j2 = (j + 1) % n
    F = np.stack([i * n + j, i * n + j2, (i + 1) * n + j2, (i + 1) * n + j], -1).reshape(-1, 4).tolist(); yol = np.r_[0, np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))]
    if kapak: F += [list(range(n))[::-1], [(m - 1) * n + x for x in range(n)]]
    o = ag.koy(ad, V, F, k); o['yol'] = float(yol[-1]); uv = np.stack([np.tile(w, m) * np.repeat(r, n), np.repeat(yol, n)], 1)
    o.data.attributes.new('yer', 'FLOAT_VECTOR', 'POINT').data.foreach_set('vector', np.stack([np.tile(np.cos(w), m) * np.repeat(r, n) + P[0, 0], np.tile(np.sin(w), m) * np.repeat(r, n) + P[0, 1], np.repeat(yol, n)], 1).astype(np.float32).ravel()); return o, uv


def egri(P, alt=8): P = np.asarray(P, float); X = ag._egri(P + [1e3, 0, 0], alt); return X - [1e3, 0, 0]


def alan_koy(ad, A, k, mal, duz=1, **ayar): V, F = A.ag(duz); o = ag.koy(ad, V, F.tolist(), k); return M.giydir(o, mal, **ayar)


def halat(ad, P, r, k, renk=IP, adim=6.0, lif=3):
    """Üç kollu bükümlü halat"""
    P = egri(P, 6) if len(P) < 40 else np.asarray(P, float); y = np.r_[0, np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))]; m = max(12, int(y[-1] / (r * .9))); s = np.linspace(0, y[-1], m); Q = np.stack([np.interp(s, y, P[:, i]) for i in range(3)], 1); t = np.gradient(Q, axis=0); t /= np.linalg.norm(t, axis=1)[:, None] + 1e-9
    a = np.empty((m, 3)); u = np.cross(t[0], [0, 0, 1] if abs(t[0][2]) < .9 else [1, 0, 0]); a[0] = u / np.linalg.norm(u)
    for i in range(1, m): u = a[i - 1] - t[i] * (a[i - 1] @ t[i]); a[i] = u / (np.linalg.norm(u) + 1e-9)
    b = np.cross(t, a); L = []
    for j in range(lif): w = s / (r * adim) * 2 * math.pi + j * 2 * math.pi / lif; o, uv = tup(f'{ad}_{j}', Q + (a * np.cos(w)[:, None] + b * np.sin(w)[:, None]) * r * .52, r * .56, k, 7); L.append(M.giydir(o, 'yun', renk=renk, uv=uv, kir=.35))
    return L


def tahta(ad, olc, k, m=None, eksen=0, tohum=0, kirik=(), renk=MESE, islak=0.0, **ayar):
    """Kaba yontulmuş kalas. kirik: +1/−1 uçları kıymıklı kopuk"""
    o = ag.kutu(ad, olc, k, pah=min(olc) * .14, bol=3 if kirik else 2, puruz=min(olc) * .10, tohum=tohum)
    for yon in kirik:
        me = o.data; P = np.empty(len(me.vertices) * 3, np.float32); me.vertices.foreach_get('co', P); P = P.reshape(-1, 3); L = olc[eksen]; dr = min(L * .35, max(olc[i] for i in range(3) if i != eksen) * 1.9); u = P[:, eksen] * yon; y = [i for i in range(3) if i != eksen]
        g = np.abs(gurultu(P[:, y[0]] * 1.0, P[:, y[1]] * 1.0, P[:, 0] * 0 + tohum, 46, tohum + 3, 2)) * 1.5; q = np.clip((u - (L / 2 - dr)) / dr, 0, 1); P[:, eksen] -= yon * q * dr * np.clip(g, 0, 1); me.vertices.foreach_set('co', P.ravel()); me.update()
    M.giydir(o, 'ahsap', renk=renk, eksen=eksen, **{**dict(kir=.4, asinma=.4), **ayar})
    if m is not None: o.matrix_world = m
    return o


def sirik(ad, a, b, ra, rb, k, renk=MESE, egrilik=.012, tohum=0, sivri=0.0, n=14, kirik=0.0, **ayar):
    """Yuvarlak ağaç: a → b. sivri: b ucunda yontulmuş sivri boy (m). kirik: b ucunda kıymık boyu"""
    a, b = np.array(a, float), np.array(b, float); L = np.linalg.norm(b - a); m = max(10, int(L / .05)); u = np.linspace(0, 1, m); r_ = np.random.default_rng(tohum); d = (b - a) / L; y = np.cross(d, [.3, .2, 1]); y /= np.linalg.norm(y); z = np.cross(d, y)
    P = a + (b - a) * u[:, None] + y * (np.sin(u * 5 + r_.random() * 6) * egrilik)[:, None] + z * (np.sin(u * 7 + r_.random() * 6) * egrilik * .7)[:, None]; q = ra + (rb - ra) * u
    if sivri: q = q * np.clip((1 - u) * L / sivri, .04, 1) ** .9
    bic = lambda w, i: 1 + .05 * np.sin(w * 3 + i * .3 + tohum) + .035 * np.sin(w * 5 - i * .2); o, uv = tup(ad, P, q, k, n, bic=bic)
    if kirik:
        me = o.data; V = np.empty(len(me.vertices) * 3, np.float32); me.vertices.foreach_get('co', V); V = V.reshape(-1, 3); s = (V - a) @ d; g = np.clip((s - (L - .03)) / .03, 0, 1); V += d * (g * kirik * (r_.random(len(V)) ** 1.6 * 1.6 - .5))[:, None]; me.vertices.foreach_set('co', V.astype(np.float32).ravel()); me.update()
    return M.giydir(o, 'ahsap', renk=renk, uv=uv, **{**dict(kir=.35, asinma=.4), **ayar})


def yerles(L, m):
    for o in L: o.matrix_world = m @ o.matrix_world
    return L


def birlestir(L, ad, k):
    """Değiştiriciler uygulanır, tek ağ olur"""
    bpy.context.view_layer.update(); dg = bpy.context.evaluated_depsgraph_get(); Y = []
    for o in L: me = bpy.data.meshes.new_from_object(o.evaluated_get(dg), preserve_all_data_layers=True, depsgraph=dg); me.transform(o.matrix_world); n = bpy.data.objects.new('t_' + o.name, me); k.objects.link(n); Y.append(n)
    if len(Y) > 1:
        with bpy.context.temp_override(active_object=Y[0], object=Y[0], selected_objects=Y, selected_editable_objects=Y): bpy.ops.object.join()
    for o in L: bpy.data.objects.remove(o)
    Y[0].name = ad; Y[0].data.name = ad; Y[0]['iki_yuz'] = 1; return Y[0]


# ================================================================ kemikler
def _kemik(ad, A, k, **ayar): return [alan_koy(ad, A, k, 'kemik', renk=KEMIK, **{**dict(kir=.38), **ayar})]


def kafatasi(ad, k, cene=True, kirik=False, tohum=0, vox=.0011):
    A = Alan((-.090, -.120, -.045), (.090, .110, .165), vox); r = np.random.default_rng(tohum)
    A.ekle(elips((0, -.014, .082), (.0700, .0890, .0650))); A.ekle(elips((0, .036, .084), (.0545, .0440, .0470)), .022); A.ekle(elips((0, -.062, .060), (.0500, .0400, .0430)), .022)
    A.ekle(elips((0, .052, .026), (.0385, .0300, .0440)), .014); A.cikar(ayna(elips((.0830, .034, .056), (.0225, .0300, .0320))), .012)
    A.ekle(zincir_([(-.0470, .0560, .0585), (-.0300, .0745, .0635), (-.0130, .0800, .0585), (.0130, .0800, .0585), (.0300, .0745, .0635), (.0470, .0560, .0585)], [.0055, .0070, .0065, .0065, .0070, .0055]), .008)
    A.ekle(ayna(zincir_([(.0250, .0700, .0135), (.0400, .0610, .0150), (.0530, .0440, .0215), (.0610, .0200, .0290), (.0635, -.0040, .0330)], [.0105, .0100, .0068, .0046, .0050])), .006); A.ekle(ayna(zincir_([(.0470, .0560, .0580), (.0500, .0510, .0400), (.0500, .0490, .0220)], [.0050, .0042, .0060])), .004)
    A.ekle(elips((0, .064, -.004), (.0270, .0250, .0190)), .010); A.ekle(kapsul((0, .0780, .0560), (0, .0910, .0330), .0058, .0040), .006)
    A.cikar(ayna(elips((.0250, .0800, .0380), (.0180, .0250, .0162))), .005); A.cikar(ayna(kapsul((.0245, .0800, .0385), (.0140, .0360, .0400), .0150, .0060)), .004)
    A.cikar(kapsul((0, .1050, .0240), (0, .0420, .0220), .0062, .0050), .003); A.cikar(ayna(kapsul((.0058, .1050, .0120), (.0045, .0460, .0140), .0074, .0060)), .004)
    A.cikar(elips((0, -.018, .006), (.0160, .0180, .0160)), .004); A.cikar(ayna(elips((.0400, .010, -.002), (.0170, .0320, .0150))), .008); A.ekle(ayna(kapsul((.0560, -.0250, .0240), (.0530, -.0180, -.0010), .0100, .0060)), .008)
    eksik = set(r.integers(0, 14, 2 + 2 * kirik).tolist())
    for i in range(14):
        if i in eksik: continue
        u = (i - 6.5) / 6.5; x, y = .0245 * math.sin(u * 1.25) / math.sin(1.25), .0850 - .0330 * abs(u) ** 2.1; b = .0040 if abs(u) < .5 else .0046; A.ekle(kapsul((x, y, -.0140), (x * 1.01, y + .0008, -.0255 + .0012 * r.random()), b * .92, b * .72), .0012)
    ic = Alan(A.lo, A.lo + (A.n - 1) * vox, vox); ic.ekle(elips((0, -.012, .084), (.0640, .0830, .0590))); ic.ekle(elips((0, .032, .086), (.0480, .0380, .0400)), .02)
    if kirik: A.d = np.maximum(A.d, -ic.d); x, y, z = np.meshgrid(*A.ek, indexing='ij', sparse=True); g = gurultu(x, y, z, 55, 5 + tohum, 3) * .011; A.d = np.maximum(A.d, -(elips((.046, -.020, .140), (.030, .036, .036))[0](x, y, z) + g)); A.d = np.maximum(A.d, .0011 - np.abs((x - .046) * .8 + (y + .02) * .5 + g * 1.4) - np.clip((.072 - z) * .5, 0, 1) - np.clip((y - .06) * .4, 0, 1))
    A.kabart(lambda x, y, z: .0011 * gurultu(x, y, z, 34, 3 + tohum, 3) - .0010 * (np.abs(x + .004 * gurultu(x, y, z, 160, 8, 2)) < .0009) * (z > .10) - .0009 * (np.abs(y - .018 + .004 * gurultu(x, y, z, 170, 9, 2)) < .0009) * (z > .085)); L = _kemik(ad, A, k, tohum=tohum)
    if cene: L += yerles(cene_kemigi(ad + '_cene', k, tohum), T((0, .002, -.004)) @ R(-7, 'X'))
    return L


def cene_kemigi(ad, k, tohum=0):
    A = Alan((-.070, -.030, -.075), (.070, .105, .040), .0011); r = np.random.default_rng(tohum + 50)
    A.ekle(ayna(zincir_([(.0500, .0030, .0230), (.0505, .0000, .0000), (.0480, .0060, -.0230), (.0430, .0230, -.0370), (.0330, .0480, -.0450), (.0190, .0700, -.0500), (.0000, .0790, -.0510)], [.0050, .0065, .0085, .0088, .0085, .0088, .0095])), .004); A.ekle(ayna(kutu((.0490, .0090, -.0080), (.0032, .0150, .0200), .003)), .008); A.ekle(ayna(kapsul((.0480, .0230, .0060), (.0470, .0260, .0180), .0042, .0024)), .005)
    A.ekle(zincir_([(-.0360, .0400, -.0360), (-.0200, .0660, -.0385), (0, .0745, -.0390), (.0200, .0660, -.0385), (.0360, .0400, -.0360)], .0068), .006); A.ekle(elips((0, .0800, -.0560), (.0150, .0090, .0080)), .006)
    for i in range(14):
        if r.random() < .16: continue
        u = (i - 6.5) / 6.5; x, y = .0235 * math.sin(u * 1.3) / math.sin(1.3) * 1.18, .0790 - .0360 * abs(u) ** 2.0; b = .0036 if abs(u) < .5 else .0044; A.ekle(kapsul((x, y, -.0370), (x, y, -.0280), b * .9, b * .75), .0012)
    A.kabart(lambda x, y, z: .0009 * gurultu(x, y, z, 40, 6, 3)); return _kemik(ad, A, k, tohum=tohum)


def _omur(A, c, s, dik=(0, 0, 1), k=.004):
    """Tek omur: gövde, diken, yan çıkıntılar. s: ölçek"""
    c = np.array(c, float); d = np.array(dik, float); d /= np.linalg.norm(d); A.ekle(kapsul(c - d * .0065 * s, c + d * .0065 * s, .0150 * s), k); g = np.cross([1, 0, 0], d); g /= np.linalg.norm(g)          # g: öne
    A.ekle(zincir_([c - g * .012 * s, c - g * .030 * s - d * .002 * s, c - g * .050 * s - d * .018 * s], [.0075 * s, .0055 * s, .0042 * s]), .004)
    for y in (-1, 1): A.ekle(kapsul(c - g * .016 * s, c - g * .024 * s + np.array([y * .030 * s, 0, 0]), .0060 * s, .0045 * s), .004)


def kaburga_kafesi(ad, k, eksik=(), tohum=0, vox=.0021):
    """Göğüs kafesi: omurga arkada (−y), z = 0 bel başı"""
    A = Alan((-.165, -.135, -.045), (.165, .150, .425), vox); r = np.random.default_rng(tohum); G = [.054, .084, .103, .117, .127, .133, .136, .137, .134, .127, .113, .092]; D = [.060, .082, .098, .108, .114, .117, .118, .117, .113, .106, .096, .082]; S = [80, 80, 80, 80, 79, 77, 74, 62, 46, 28, -4, -26]
    Z = [.385 - i * .0305 for i in range(12)]; yo = lambda z: -.062 - .022 * math.sin((z + .02) / .42 * math.pi)
    for i, z in enumerate(Z): _omur(A, (0, yo(z), z), .92 + .02 * i)
    for i in range(12):
        for y in (-1, 1):
            if (i, y) in eksik: continue
            th = np.radians(np.linspace(-83, S[i] - 6 * r.random(), 20)); u = np.linspace(0, 1, 20); x = y * G[i] * np.cos(th) ** .92; yy = yo(Z[i]) + D[i] + (D[i] - .004) * np.sin(th) - .006; dus = (.030 + .0125 * min(i, 8)) * u ** 1.25; z = Z[i] + .008 * np.sin(u * 3.1) - dus + r.normal() * .0015
            q = np.array([.0044 if u_ > .1 else .0056 for u_ in u]) * (1.0 - .12 * (i > 9)); q[-1] *= 1.25
            for e in (-1, 1): A.ekle(zincir_(np.stack([x, yy, z + e * .0030], 1), q * .80), .0025)
    if tohum % 2 == 0:
        A.ekle(kutu((0, .138, .325), (.0190, .0050, .0230), .004), .004); A.ekle(kutu((0, .143, .250), (.0145, .0045, .0500), .004), .006); A.ekle(kapsul((0, .142, .200), (0, .138, .178), .0065, .0030), .006)
        for i in range(6): z1 = Z[i] - (.030 + .0125 * i) + .004; A.ekle(ayna(kapsul((G[i] * math.cos(math.radians(S[i])) + .004, .118 + .003 * i, z1), (.012, .139, z1 + .012), .0045, .0042)), .004)
    A.kabart(lambda x, y, z: .0010 * gurultu(x, y, z, 60, 11 + tohum, 3)); return _kemik(ad, A, k, tohum=tohum)


def omurga(ad, k, n=9, tohum=0, egim=.6):
    A = Alan((-.070, -.110, -.02), (.070, .16, .45), .0020)
    for i in range(n): u = i / max(1, n - 1); _omur(A, (0, .10 * math.sin(u * 2.2) * egim, .02 + i * .036), 1.18 - .035 * i, (0, .10 * 2.2 * math.cos(u * 2.2) * egim / .29, 1))
    A.kabart(lambda x, y, z: .0010 * gurultu(x, y, z, 60, 21 + tohum, 3)); return _kemik(ad, A, k, tohum=tohum)


def legen(ad, k):
    A = Alan((-.160, -.110, -.115), (.160, .095, .130), .0021); D = np.array(R(24, 'Y').to_3x3() @ R(-24, 'Z').to_3x3()); A.ekle(ayna(elips((.0800, -.010, .0420), (.0520, .0145, .0680), D)))
    A.cikar(ayna(elips((.0740, .0160, .0560), (.0430, .0190, .0520), D)), .006); pass
    A.ekle(elips((0, -.050, .020), (.0400, .0170, .0520)), .014); A.ekle(kapsul((0, -.052, -.020), (0, -.040, -.062), .0130, .0055), .010)
    for z in (.040, .018, -.004): A.cikar(ayna(kapsul((.015, -.030, z), (.015, -.080, z), .0042)), .003)
    A.ekle(ayna(elips((.0820, .006, -.022), (.0330, .0300, .0310))), .014); A.ekle(ayna(zincir_([(.070, .018, -.030), (.040, .046, -.040), (0, .052, -.042)], [.0120, .0082, .0110])), .008); A.ekle(ayna(zincir_([(.078, -.010, -.045), (.066, -.020, -.086), (.040, .010, -.090), (.012, .042, -.060)], [.0140, .0150, .0080, .0085])), .008)
    A.cikar(ayna(elips((.1080, .008, -.024), (.0250, .0245, .0245))), .004); A.kabart(lambda x, y, z: .0012 * gurultu(x, y, z, 50, 31, 3)); return _kemik(ad, A, k)


def uzun(ad, k, tur='uyluk', kirik=False, tohum=0):
    """uyluk · kaval · pazu · onkol: z boyunca, alt uç z = 0"""
    L = dict(uyluk=.445, kaval=.372, pazu=.315, onkol=.250)[tur]; A = Alan((-.055, -.050, -.012), (.075, .050, L + .03), .0016); ek = lambda *a, k=.008: A.ekle(*a, k)
    if tur == 'uyluk':
        A.ekle(zincir_([(0, .000, .40), (.002, .008, .30), (.002, .010, .20), (0, .004, .08), (0, 0, .03)], [.0150, .0125, .0122, .0140, .0200])); ek(kapsul((.004, 0, .398), (.040, .002, .428), .0150, .0125)); ek(elips((.046, .002, .432), (.0235, .0230, .0235)), k=.005); ek(elips((-.010, -.004, .412), (.0170, .0180, .0210)))
        for s in (-1, 1): ek(elips((s * .0205, -.006, .0200), (.0175, .0290, .0215)))
        A.cikar(kapsul((0, -.045, .010), (0, -.010, .012), .0085), .005)
    elif tur == 'kaval':
        A.ekle(zincir_([(0, 0, .34), (0, .004, .25), (0, .003, .12), (.002, 0, .02)], [.0170, .0118, .0092, .0125])); ek(elips((0, 0, .358), (.0370, .0245, .0155)), k=.014); ek(kapsul((0, .016, .322), (0, .012, .290), .0100, .0050)); ek(elips((.002, 0, .016), (.0205, .0170, .0140))); ek(kapsul((.018, 0, .016), (.021, 0, -.004), .0070, .0050)); A.ekle(zincir_([(-.034, -.010, .345), (-.030, -.010, .20), (-.024, -.004, .04), (-.021, -.002, -.002)], [.0082, .0050, .0048, .0072]), .003)
    elif tur == 'pazu':
        A.ekle(zincir_([(0, 0, .285), (0, .002, .16), (0, 0, .03)], [.0150, .0100, .0110])); ek(elips((.010, -.002, .295), (.0225, .0215, .0210)), k=.012); ek(elips((0, 0, .014), (.0300, .0115, .0135)), k=.014); A.cikar(elips((0, -.012, .024), (.0095, .0080, .0100)), .004)
    else:
        A.ekle(zincir_([(-.012, 0, .235), (-.020, .004, .12), (-.013, 0, .012)], [.0095, .0062, .0105])); A.ekle(zincir_([(.010, -.004, .243), (.016, -.002, .12), (.013, 0, .008)], [.0130, .0060, .0066]), .003); ek(kapsul((.010, -.008, .243), (.010, -.010, .262), .0120, .0100))
    if kirik: z0 = L * (.52 + .1 * ((tohum * 7) % 3 - 1)); x, y, z = np.meshgrid(*A.ek, indexing='ij', sparse=True); A.d = np.maximum(A.d, z - z0 - .030 * gurultu(x, y, z * .15, 85, 41 + tohum, 2) - x * .8)
    A.kabart(lambda x, y, z: .0009 * gurultu(x, y, z * .5, 60, 45 + tohum, 3)); return _kemik(ad, A, k, tohum=tohum)


def kurek(ad, k):
    A = Alan((-.075, -.040, -.115), (.090, .040, .090), .0018); x, y, z = np.meshgrid(*A.ek, indexing='ij', sparse=True); q = [-(x + .046), x * .45 + z * .893 - .043, x * .72 - z * .69 - .044]; e = .006 * np.log(sum(np.exp(np.clip(v / .006, -40, 40)) for v in q))
    A.d = np.minimum(A.d, np.clip(np.maximum(np.abs(y - .10 * x * x / .02 * .06 + .006) - .0032, e + .0035 * gurultu(x, y * 0, z, 45, 52, 2)), -.08, .08)); A.ekle(zincir_([(-.045, 0, .052), (-.045, 0, -.02), (-.040, 0, -.078)], [.0045, .0052, .0056]), .004); A.ekle(zincir_([(-.050, -.004, .025), (.010, -.020, .034), (.055, -.026, .046), (.068, -.012, .052)], [.0045, .0060, .0080, .0070]), .006); A.ekle(elips((.056, .002, .024), (.0110, .0130, .0190)), .010)
    A.kabart(lambda x, y, z: .0008 * gurultu(x, y, z, 60, 51, 3)); return _kemik(ad, A, k)


def el_kemigi(ad, k, ayak=False, tohum=0):
    """El ya da ayak kemikleri: düz serili, bilek −y"""
    r = np.random.default_rng(tohum); s = 1.35 if ayak else 1.0; A = Alan((-.060 * s, -.055 * s, -.004), (.060 * s, .150 * s, .040 * s), .0013); b = lambda p, q, a: (A.ekle(kapsul(p, q, a * .72)), A.ekle(elips(p, (a, a, a)), .003), A.ekle(elips(q, (a, a, a)), .003))
    for i in range(8): A.ekle(elips(((i % 4 - 1.5) * .0125 * s, (-.030 + .013 * (i // 4)) * s, .008), (.0072 * s, .0068 * s, .0070 * s)), .0015)
    if ayak: A.ekle(elips((0, -.055, .020), (.020, .034, .021)), .006); A.ekle(elips((.004, -.028, .036), (.018, .020, .014)), .006)
    for i in range(5):
        x = (i - 2) * .0165 * s; y = (-.008 + (.004 if i else -.010)) * s; a = (i - 2) * .10 + r.normal() * .05; L = (.046, .062, .066, .060, .050)[i] * s; h = .008; p = np.array([x, y, h])
        for q in ((L, .034, .022, .016) if i else (L, .030, .022)): q2 = p + np.array([math.sin(a) * q, math.cos(a) * q, 0]) * (1 if not ayak or q == L else .62); b(tuple(p), tuple(q2), .0056 * s * (1 - .07 * i)); p = q2 + np.array([math.sin(a), math.cos(a), 0]) * .007; a += r.normal() * .10
    return _kemik(ad, A, k, tohum=tohum)


@parca('kemik')
def kafa_tam(k): return yerles(kafatasi('kafa_a', k, True, False, 0), T((0, 0, .062)))
@parca('kemik')
def kafa_cenesiz(k): return yerles(kafatasi('kafa_b', k, False, False, 1), T((0, 0, .030)))
@parca('kemik')
def kafa_kirik(k): return yerles(kafatasi('kafa_c', k, False, True, 2), T((0, 0, .030)))
@parca('kemik')
def cene(k): return yerles(cene_kemigi('cene_tek', k, 3), T((0, 0, .062)))
@parca('kemik')
def kafes(k): return yerles(kaburga_kafesi('kafes_a', k, tohum=0), T((0, 0, .04)))
@parca('kemik')
def kafes_eksik(k): return yerles(kaburga_kafesi('kafes_b', k, {(1, 1), (4, -1), (6, 1), (8, 1), (9, -1), (0, -1)}, tohum=1), T((0, 0, .04)))
@parca('kemik')
def omurga_parca(k): return omurga('omurga_a', k)
@parca('kemik')
def bel(k): return omurga('omurga_b', k, 5, 2, .3)
@parca('kemik')
def legen_kemigi(k): return yerles(legen('legen_a', k), T((0, 0, .108)))
@parca('kemik')
def uyluk(k): return uzun('uyluk_a', k)
@parca('kemik')
def uyluk_kirik(k): return uzun('uyluk_b', k, 'uyluk', True, 1)
@parca('kemik')
def kaval(k): return uzun('kaval_a', k, 'kaval')
@parca('kemik')
def pazu(k): return uzun('pazu_a', k, 'pazu')
@parca('kemik')
def onkol(k): return uzun('onkol_a', k, 'onkol')
@parca('kemik')
def kurek_kemigi(k): return yerles(kurek('kurek_a', k), T((0, 0, .09)))
@parca('kemik')
def el(k): return el_kemigi('el_a', k)
@parca('kemik')
def ayak(k): return el_kemigi('ayak_a', k, True, 1)


# ================================================================ kuru ağaç, torba, karga
DAL_ASILI = [(.42, -.04, 3.30, .115), (.95, -.10, 3.80, .098), (1.60, -.06, 4.06, .084), (2.25, -.10, 4.26, .068), (2.85, -.05, 4.72, .044), (3.15, .04, 5.40, .018)]
ASMA = (1.95, -.075, 4.165)          # ipin dala bağlandığı yer


@parca('agac')
def kuru_agac(k, tohum=4):
    r = np.random.default_rng(tohum); ANA = [[(0, 0, -.40, .42), (.02, 0, .10, .345), (.07, .02, .85, .280), (-.01, .03, 1.65, .245), (.05, 0, 2.45, .220)],
        [(.04, 0, 2.30, .175), (-.30, .05, 3.05, .145), (-.52, .00, 4.05, .118), (-.98, .10, 5.10, .088), (-.92, .16, 6.25, .055), (-1.22, .10, 7.35, .022)], [(.06, 0, 2.35, .170), (.42, -.04, 3.25, .138), (.60, .05, 4.05, .112), (.92, .00, 4.95, .080), (1.32, .10, 5.85, .048), (1.42, .00, 6.80, .018)],
        DAL_ASILI, [(0, .03, 2.10, .125), (-.20, .55, 2.80, .102), (-.52, 1.05, 3.75, .070), (-.60, 1.45, 4.85, .030)], [(.04, 0, 1.55, .115), (-.40, -.16, 1.86, .092), (-.60, -.22, 2.00, .080)]]
    DAL = [np.array(egri([q[:3] for q in a], 6)) for a in ANA]; YR = [np.interp(np.linspace(0, len(a) - 1, len(D)), range(len(a)), [q[3] for q in a]) for a, D in zip(ANA, DAL)]
    for D, seviye in zip(DAL[1:5], (1, 1, 1, 1)): pass
    def buda(D, Y, sev, ana):          # yan dallar: yukarı ve dışa, dirsekli
        n = (11, 7, 4)[sev - 1]; ic = np.array([.1, .1, 3.0])
        for i in range(n):
            u = .22 + .77 * (i + r.random()) / n; q = min(len(D) - 2, int(u * (len(D) - 1))); p = D[q]; rr = Y[q] * (.40 + .28 * r.random())
            if rr < .0032: continue
            t = D[q + 1] - D[q]; t /= np.linalg.norm(t); y = np.cross(t, r.normal(size=3)); y /= np.linalg.norm(y); dis = p - ic; dis[2] *= .3; dis /= np.linalg.norm(dis) + 1e-6; d = t * .55 + y * .85 + dis * .30 + np.array([0, 0, .42]); d /= np.linalg.norm(d)
            L = min(2.3, 9.0 * rr ** .60 * (.65 + .6 * r.random())); m = 7; P = [p]
            for _ in range(m): d = d + r.normal(size=3) * .34 + np.array([0, 0, .06]); d /= np.linalg.norm(d); P.append(P[-1] + d * L / m)
            E = egri(P, 3); Z = np.interp(np.linspace(0, 1, len(E)), [0, .5, 1], [rr, rr * .62, max(.0022, rr * .16)]); DAL.append(E); YR.append(Z)
            if sev < 3: buda(E, Z, sev + 1, False)
    for D, Y in list(zip(DAL, YR))[1:5]: buda(D, Y, 1, True)
    A = Alan((-2.9, -2.0, -.45), (3.9, 2.6, 8.0), .0145)
    for D, Y in zip(DAL, YR):
        for i in range(len(D) - 1):
            if Y[i] > .024: A.ekle(kapsul(D[i], D[i + 1], Y[i], max(Y[i + 1], .014)), min(.045, Y[i] * .35))
    for i in range(8): a = i / 8 * 6.28 + r.random() * .5; L = .75 + .55 * r.random(); A.ekle(zincir_([(math.cos(a) * .16, math.sin(a) * .16, .42), (math.cos(a) * .36, math.sin(a) * .36, .12), (math.cos(a + .15) * L * .7, math.sin(a + .15) * L * .7, .0), (math.cos(a + .25) * L, math.sin(a + .25) * L, -.12)], [.13, .115, .075, .035]), .045)
    A.cikar(elips((.02, -.26, 1.18), (.075, .12, .15)), .04); A.cikar(elips((-.62, -.225, 2.02), (.05, .05, .05)), .02)          # kovuk, kopuk dal
    def kabuk(x, y, z):
        w = z * .55; a, b = x * np.cos(w) - y * np.sin(w), x * np.sin(w) + y * np.cos(w); g = np.clip(1 - (z - 2.6) / 3.2, .25, 1); return g * (.019 * (1 - 2 * np.abs(gurultu(a * 13, b * 13, z * 1.5, 1, 61, 2))) + .006 * gurultu(a * 40, b * 40, z * 5, 1, 62, 2))
    A.kabart(kabuk); L = [alan_koy('govde', A, k, 'ahsap', duz=0, renk=KURU, kir=.30, asinma=.35)]
    for j, (D, Y) in enumerate(zip(DAL, YR)):
        m = Y <= .030
        if m.sum() < 3: continue
        i = max(0, np.argmax(m) - 1); o, uv = tup(f'dal{j}', D[i:], np.maximum(Y[i:], .0018), k, 7); L.append(M.giydir(o, 'ahsap', renk=KURU, uv=uv, kir=.3))
    p = np.array(ASMA); q = p + [.0, 0, 0]; c = [q + np.array([(i / 40 - .5) * .10, math.cos(i / 40 * 2 * math.pi * 3) * .088, math.sin(i / 40 * 2 * math.pi * 3) * .088]) for i in range(41)]; L += halat('dugum', c, .0125, k); return L


@parca('agac')
def torba(k):
    """Başa geçirilmiş çuval: askerin 'head' çerçevesinde (gövde ölçüsünde) durur"""
    A = Alan((-.17, -.19, 1.36), (.17, .19, 1.86), .0030); A.ekle(elips((0, .006, 1.640), (.112, .132, .150))); A.ekle(kapsul((0, -.005, 1.52), (0, -.010, 1.462), .092, .070), .04); A.ekle(kapsul((0, -.010, 1.462), (0, -.012, 1.405), .068, .092), .02); A.ekle(kutu((0, -.01, 1.765), (.085, .030, .022), .018), .05); A.ekle(ayna(kapsul((.075, -.01, 1.765), (.118, -.015, 1.795), .022, .010)), .03)
    A.kabart(lambda x, y, z: .0042 * gurultu(x, y, z * .55, 17, 71, 3) + .0065 * np.cos(np.arctan2(y + .01, x) * 13 + 3 * gurultu(x, y, z, 6, 72, 2)) * np.exp(-((z - 1.462) / .050) ** 2)); ic = A.kopya().sis(-.0075); A.kes(yarim((0, 0, 1.402), (0, 0, 1))); A.kabuk(ic); L = [alan_koy('cuval', A, k, 'yun', renk=(.27, .205, .125), kir=.55)]
    for j, z in enumerate((1.455, 1.470, 1.484)): c = [(math.cos(w) * .079, math.sin(w) * .079 - .010, z + .006 * math.sin(w)) for w in np.linspace(0, 2 * math.pi, 49)]; L += halat(f'ilmik{j}', c, .0095, k)
    return L


def _karga(ad, k, ucan=False):
    TUY = (.0085, .0088, .0115); A = Alan((-.075, -.24, -.005), (.075, .19, .23), .0020); e = 26 if not ucan else 4; c, s = math.cos(math.radians(e)), math.sin(math.radians(e)); D = np.array(R(e, 'X').to_3x3()); z0 = .118
    A.ekle(elips((0, 0, z0), (.0440, .1000, .0460), D)); b = v3(0, .098 * c + .006, z0 + .098 * s + .022); A.ekle(kapsul((0, .055 * c, z0 + .055 * s), b, .0350, .0265), .020); A.ekle(elips(b, (.0270, .0330, .0265)), .012); A.ekle(kapsul(b + v3(0, .026, 0), b + v3(0, .078, -.012), .0110, .0022), .006); A.ekle(kapsul(b + v3(0, .024, -.007), b + v3(0, .066, -.014), .0080, .0020), .003)
    A.ekle(kutu(v3(0, -.150 * c, z0 - .150 * s), (.0220, .0680, .0050), .004, D), .014)
    if not ucan: A.ekle(ayna(elips((.0360, -.030 * c, z0 + .006 - .02 * s), (.0135, .1080, .0370), np.array(R(e - 5, 'X').to_3x3()))), .006)
    A.kabart(lambda x, y, z: .0020 * np.abs(gurultu(x * 1.0, y * .42, z * 1.0, 95, 81, 2))); L = [alan_koy(ad, A, k, 'deri', renk=TUY, kir=.05, asinma=.10)]
    for y in (-1, 1): L.append(M.giydir(*(lambda q: (q[0], 'pirinc'))(ag.kure(f'{ad}_goz{y}', .0042, k, tuple(b + v3(y * .0235, .012, .006)))), renk=(.02, .015, .01)))
    if ucan:
        for y in (-1, 1):
            V, F = [], []
            for i in range(11):          # tüyler: her biri dar bir yaprak
                u = i / 10; kok = v3(y * (.03 + .24 * min(u * 1.6, 1)), .05 + .035 * math.sin(u * 2.4), z0 + .02 + .055 * u); a = math.radians(-100 + 95 * max(0, u - .35) / .65); boy = .15 + .11 * u; d = v3(y * math.cos(a), math.sin(a), .10 * u); d /= np.linalg.norm(d); g = np.cross(d, [0, 0, 1]); n = len(V)
                for t, w in ((0, .020), (.35, .024), (.75, .019), (1, .004)): V += [kok + d * boy * t - g * w, kok + d * boy * t + g * w + v3(0, 0, .004)]
                F += [(n + 2 * q, n + 2 * q + 1, n + 2 * q + 3, n + 2 * q + 2) for q in range(3)]
            o = ag.koy(f'{ad}_kanat{y}', V, F, k); M.giydir(o, 'deri', renk=TUY, kir=.05); L.append(o)
    else:
        for y in (-1, 1):
            o, uv = tup(f'{ad}_bacak{y}', [(y * .016, .005, .085), (y * .018, .000, .045), (y * .019, .010, .004)], [.0060, .0032, .0030], k, 7); L.append(M.giydir(o, 'deri', renk=(.012, .011, .010), uv=uv))
            for w in (-35, 0, 35, 180): o, uv = tup(f'{ad}_p{y}{w}', [(y * .019, .010, .005), (y * .019 + math.sin(math.radians(w)) * .034, .010 + math.cos(math.radians(w)) * .034, .003)], [.0028, .0016], k, 6); L.append(M.giydir(o, 'deri', renk=(.012, .011, .010), uv=uv))
    return L


def v3(x, y, z): return np.array([x, y, z], float)
@parca('agac')
def karga(k): return _karga('karga_a', k)
@parca('agac')
def karga_ucan(k): return _karga('karga_b', k, True)


# ================================================================ savaş artığı
def _ok(ad, k, m, r, kirik=False, renk=(.42, .37, .28)):
    L = [sirik(ad + '_sap', (0, 0, 0), (0, 0, .70 if not kirik else .34), .0048, .0044, k, renk=(.30, .20, .105), egrilik=.0015, n=7, kirik=.05 if kirik else 0)]
    if not kirik:
        for i in range(3):
            w = i * 2 * math.pi / 3; c, s = math.cos(w), math.sin(w); q = [(.004, .555), (.020, .575), (.0215, .650), (.011, .685), (.004, .680)]; o = ag.koy(f'{ad}_tuy{i}', [(c * a, s * a, z + .004 * math.sin(z * 300)) for a, z in q], [(0, 1, 2, 3, 4)], k); o['iki_yuz'] = 1; L.append(M.giydir(o, 'yun', renk=renk, kir=.5))
        o, uv = tup(ad + '_sargi', [(0, 0, .548), (0, 0, .562)], .0062, k, 7); L.append(M.giydir(o, 'yun', renk=(.16, .05, .035), uv=uv))
    return yerles(L, m)


@parca('artik')
def ok_kumesi(k):
    r = np.random.default_rng(12); L = []
    for i in range(11):
        a, q = r.random() * 6.28, r.random() ** .6 * .75; L += _ok(f'ok{i}', k, T((math.cos(a) * q, math.sin(a) * q, -.08 - .06 * r.random())) @ R(28 + r.normal() * 7, 'X') @ R(r.normal() * 8, 'Y') @ R(r.random() * 360, 'Z'), r, i % 5 == 4, [(.42, .37, .28), (.10, .09, .08), (.34, .27, .17)][i % 3])
    return L


@parca('artik')
def ok_tek(k): return _ok('okt', k, T((0, 0, -.10)) @ R(24, 'X'), None)


def _temren(ad, k, m, s=1.0):
    V = np.array([(0, 0, .26), (.030, 0, .075), (0, .0075, .075), (-.030, 0, .075), (0, -.0075, .075), (0, 0, .02)]) * s; o = ag.koy(ad, V, [(0, 1, 2), (0, 2, 3), (0, 3, 4), (0, 4, 1), (5, 2, 1), (5, 3, 2), (5, 4, 3), (5, 1, 4)], k, yumusak=False); M.giydir(o, 'celik', asinma=.6, kir=.45)
    p, uv = tup(ad + '_kovan', [(0, 0, -.10 * s), (0, 0, .03 * s), (0, 0, .09 * s)], [.0185 * s, .0150 * s, .008 * s], k, 12); M.giydir(p, 'celik_dovme', uv=uv, asinma=.5); return yerles([o, p], m)


@parca('artik')
def kirik_mizrak(k):
    L = [sirik('mz1', (0, 0, -.30), (.42, .10, 1.42), .0185, .0170, k, tohum=2, kirik=.16)]; L += [sirik('mz2', (.60, -.35, .035), (1.85, .22, .030), .0165, .0175, k, tohum=5, kirik=.13)]; d = Vector((.60 - 1.85, -.35 - .22, .005)).normalized(); L += _temren('mzt', k, T((.60, -.35, .035)) @ d.to_track_quat('Z', 'Y').to_matrix().to_4x4()); return L


@parca('artik')
def mizrak(k): L = [sirik('mzd', (0, 0, -.35), (.16, .05, 1.95), .0185, .0165, k, tohum=8)]; return L + _temren('mzdt', k, T((.16, .05, 1.95)) @ Vector((.16, .05, 2.3)).normalized().to_track_quat('Z', 'Y').to_matrix().to_4x4())


@parca('artik')
def kirik_kalkan(k):
    """Yuvarlak tahta kalkan: iki tahtası kopuk, demir göbekli"""
    L, r = [], np.random.default_rng(4); RY = .43
    for i in range(7):
        x = (i - 3) * .124; h = math.sqrt(max(.004, RY ** 2 - x * x)); a, b = -h, h
        if i == 5: b = .02
        if i == 6: continue
        if i == 4: b = h * .72
        n = 40; ys = np.linspace(a, b, n); V, F = [], []
        for y in ys:
            w0, w1 = x - .060, x + .060; lim = math.sqrt(max(0, RY ** 2 - y * y)); w0, w1 = max(w0, -lim), min(w1, lim); w0, w1 = min(w0, w1), max(w0, w1)
            for X, Z in ((w0, .011), (w1, .011), (w1, 0), (w0, 0)): V.append((X, y + (0 if y < b - .06 or b > h - .01 else (r.random() - .5) * .10), Z + .055 * (1 - (X * X + y * y) / RY ** 2)))
        for j in range(n - 1): F += [(j * 4 + q, j * 4 + (q + 1) % 4, j * 4 + 4 + (q + 1) % 4, j * 4 + 4 + q) for q in range(4)]
        F += [(3, 2, 1, 0), (n * 4 - 4, n * 4 - 3, n * 4 - 2, n * 4 - 1)]; o = ag.koy(f'kt{i}', V, F, k, yumusak=False); C = np.array(V); ic = np.hypot(C[:, 0], C[:, 1]); boya = np.where(ic[:, None] < 0, 0.0, np.array((.27, .040, .028) if i % 2 else (.40, .33, .23))); o.data.attributes.new('boya', 'FLOAT_COLOR', 'POINT').data.foreach_set('color', np.c_[boya, np.ones(len(C))].astype(np.float32).ravel()); L.append(M.giydir(o, 'boya', renk_ozn='boya', asinma=.85, kir=.55))
    c = [(math.cos(w) * RY, math.sin(w) * RY, .004) for w in np.linspace(math.radians(62), math.radians(326), 70)]; o, uv = tup('kcem', c, .0085, k, 8); L.append(M.giydir(o, 'celik_dovme', uv=uv, asinma=.5, kir=.5))
    o, uv, b = ag.donel('kgob', [(.092, .060), (.086, .066), (.066, .070), (.062, .095), (.040, .118), (0, .126)], k, n=40); L.append(M.giydir(o, 'celik_dovme', uv=uv * b, asinma=.6, kir=.4)); return L


@parca('artik')
def sancak(k):
    """Eğik sırıkta yırtık bez; arma yok, iki renk"""
    L = [sirik('ssap', (0, 0, -.45), (.38, .05, 3.35), .029, .022, k, tohum=3, renk=(.13, .085, .05))]; u = Vector((.38, .05, 3.8)).normalized(); p0 = np.array((0, 0, -.45)); d = np.array(u); ust = p0 + d * 3.62; kol_ = np.array([.985, .10, -.13])
    L.append(sirik('syan', ust - kol_ * .10, ust + kol_ * 1.02, .015, .013, k, tohum=4)); W, H = .94, 1.75
    def bez(a, b):
        s = a * W; z = b * H; x = ust + kol_ * (s + .03) + np.array([0, .02, -.018]) - np.array([.02 * b, 0, 1]) * z; dal = .10 * b * math.sin(a * 7.5 + b * 2.2) + .05 * math.sin(a * 15 - b * 5) * b; return tuple(x + np.array([.10 * b * b, dal + .22 * b * b, .03 * math.sin(a * 6.0) * (1 - b)]))
    X, Y = np.meshgrid(np.linspace(0, 1, 121), np.linspace(0, 1, 201)); G = gurultu(X.ravel(), Y.ravel(), np.zeros(X.size), 9, 5, 3).reshape(X.shape); alt = .70 + .26 * np.abs(gurultu(np.linspace(0, 1, 121), np.zeros(121), np.zeros(121), 11, 9, 3)) - .16 * (np.abs(np.linspace(0, 1, 121) - .62) < .035)
    def yirtik(a, b): i, j = int(a * 120), int(b * 200); return b > alt[i] or G[j, i] > .74 - .22 * b or (a > .97 - .05 * abs(G[j, 0]) and b > .3)
    o, uv = ag.yuzey('sbez', bez, 120, 200, k, sil=yirtik, kalin=.0022); C = np.where((uv[:, :1] * .8 + uv[:, 1:] * 1.0) % .72 < .36, (.29, .034, .026), (.40, .33, .22)); o.data.attributes.new('boya', 'FLOAT_COLOR', 'POINT').data.foreach_set('color', np.c_[C, np.ones(len(C))].astype(np.float32).ravel()); L.append(M.giydir(o, 'yun', uv=uv * [W, H], renk_ozn='boya', kir=.6)); return L


def _cark(ad, k, rr=.56, kirik=(), eksik=()):
    """Araba tekeri: x-y düzleminde, ispitleri kopabilir. kirik: ispit no, eksik: çember dilimi no"""
    L = []; n = 10
    o, uv, b = ag.donel(ad + '_gobek', [(0, -.13), (.050, -.13), (.062, -.10), (.082, -.05), (.088, 0), (.082, .05), (.062, .10), (.050, .13), (0, .13)], k, n=32); L.append(M.giydir(o, 'ahsap', renk=MESE, uv=uv * b, kir=.45, asinma=.5))
    for z in (-.085, .085): q, uv = tup(f'{ad}_bil{z}', [(0, 0, z - .012), (0, 0, z + .012)], .074, k, 24); L.append(M.giydir(q, 'demir', uv=uv))
    for i in range(n): w = i / n * 2 * math.pi; d = np.array([math.cos(w), math.sin(w), 0]); b = i in kirik; L.append(sirik(f'{ad}_isp{i}', d * .07, d * (rr - .03) * (.55 if b else 1), .024, .019, k, tohum=i, egrilik=.003, n=10, kirik=.10 if b else 0))
    for i in range(5):
        if i in eksik: continue
        w = np.linspace(i / 5 * 2 * math.pi + .012, (i + 1) / 5 * 2 * math.pi - .012, 22); V, F = [], []
        for t in w:
            for a, z in ((rr - .045, -.030), (rr + .030, -.032), (rr + .030, .032), (rr - .045, .030)): V.append((math.cos(t) * a, math.sin(t) * a, z))
        for j in range(21): F += [(j * 4 + (q + 1) % 4, j * 4 + q, j * 4 + 4 + q, j * 4 + 4 + (q + 1) % 4) for q in range(4)]
        F += [(0, 1, 2, 3), (87, 86, 85, 84)]; o = ag.koy(f'{ad}_ispit{i}', V, F, k, yumusak=False); L.append(M.giydir(o, 'ahsap', renk=MESE, eksen=0, kir=.5, asinma=.5))
        c = [(math.cos(t) * (rr + .034), math.sin(t) * (rr + .034), 0) for t in w]
        for z in (-.016, .016): q, uv = tup(f'{ad}_cem{i}{z}', np.array(c) + [0, 0, z], [.0105] * 22, k, 8); L.append(M.giydir(q, 'demir', uv=uv))
    return L


@parca('artik')
def kirik_cark(k): return yerles(_cark('kc', k, kirik=(2, 3, 7), eksik=(1,)), T((0, 0, .42)) @ R(-14, 'Y') @ R(70, 'X') @ R(196, 'Z'))


@parca('artik')
def devrik_araba(k):
    """Yan yatmış iki tekerlekli yük arabası: bir tekeri havada, öteki kırık; yükü saçılmış"""
    r = np.random.default_rng(6); L = []; S = lambda *a, **q: L.append(tahta(*a, **q)); W, H, B = 1.16, .46, 2.10
    for i in range(6): S(f'dos{i}', (W / 6 - .008, B, .026), k, T(((i - 2.5) * W / 6, 0, 0)) @ R(r.normal() * .5, 'Z'), eksen=1, tohum=i, kirik=(1,) if i in (1, 4) else ())
    for s in (-1, 1):
        for j in range(3):
            if s == 1 and j == 2: continue
            S(f'yan{s}{j}', (.024, B - .02, .135), k, T((s * W / 2, .02 * r.normal(), .09 + j * .145)) @ R(r.normal() * .8, 'X'), eksen=1, tohum=10 + j + s, kirik=(-1,) if (s, j) == (1, 1) else ())
        for y in (-.92, -.05, .86): S(f'dik{s}{y}', (.055, .060, .56), k, T((s * (W / 2 + .040), y, .17)) @ R(r.normal() * 1.5, 'X'), eksen=2, tohum=20 + int(y * 9))
        S(f'ok{s}', (.075, 3.55, .085), k, T((s * .42, .78, -.075)), eksen=1, tohum=30 + s, kirik=(1,) if s == 1 else ())
    for j in range(3): S(f'arka{j}', (W, .024, .135), k, T((0, -B / 2, .09 + j * .145)) @ R(r.normal(), 'Y'), eksen=0, tohum=40 + j)
    S('dingil', (1.62, .085, .085), k, T((0, -.12, -.165)), eksen=0, tohum=44)
    L += yerles(_cark('a1', k, .54), T((.76, -.12, -.165)) @ R(90, 'Y') @ R(17, 'Z')); L += yerles(_cark('a2', k, .54, (1, 2), (0,)), T((-.76, -.12, -.165)) @ R(86, 'Y') @ R(140, 'Z'))
    return yerles(L, T((0, 0, .60)) @ R(4, 'X') @ R(-101, 'Y'))


@parca('artik')
def barikat(k):
    """Kazıklı barikat (İspanyol atı): kütük + çapraz sivri kazıklar"""
    r = np.random.default_rng(9); L = [sirik('ktk', (-1.45, 0, .62), (1.45, .03, .60), .098, .088, k, tohum=1, n=20, renk=(.17, .115, .068))]
    for i in range(9):
        x = -1.24 + i * .31; s = 1 if i % 2 else -1; a = math.radians(43 + r.normal() * 3); d = np.array([.03 * r.normal(), s * math.cos(a), math.sin(a)]); p = np.array([x, 0, .61]) - d * (.61 / d[2] + .03); q = np.array([x, 0, .61]) + d * (.95 + .12 * r.random()); L.append(sirik(f'kz{i}', p, q, .046, .040, k, tohum=i + 3, sivri=.26, egrilik=.010, renk=(.20, .135, .078)))
        if i % 2 == 0: c = [np.array([x + (j / 30 - .5) * .10, math.cos(j / 30 * 12.6) * .118, .61 + math.sin(j / 30 * 12.6) * .118]) for j in range(31)]; L += halat(f'bag{i}', c, .011, k)
    return L


def _saman(ad, k, n, kutu_, tohum, ic=None):
    """Saman telleri tek ağda (üçgen kesit)"""
    r = np.random.default_rng(tohum); V, F = [], []; a, b = np.array(kutu_[0]), np.array(kutu_[1])
    for i in range(n):
        p = a + (b - a) * r.random(3) if ic is None else ic(r); d = r.normal(size=3) * [1, 1, .35]; d /= np.linalg.norm(d); L = .10 + .18 * r.random(); y = np.cross(d, [0, 0, 1]); y /= np.linalg.norm(y) + 1e-9; z = np.cross(d, y); m = len(V); w = .0022
        for t in (-.5, 0, .5): c = p + d * L * t + np.array([0, 0, -.05 * L * (2 * t) ** 2]); V += [c + y * w, c - y * w, c + z * w]
        F += [(m + 3 * j + q, m + 3 * j + (q + 1) % 3, m + 3 * j + 3 + (q + 1) % 3, m + 3 * j + 3 + q) for j in (0, 1) for q in range(3)]
    o = ag.koy(ad, V, F, k); renk = np.repeat(np.array(SAMAN)[None] * (r.random(n)[:, None] * .7 + .55), 9, 0); o.data.attributes.new('boya', 'FLOAT_COLOR', 'POINT').data.foreach_set('color', np.c_[renk, np.ones(len(renk))].astype(np.float32).ravel()); o['iki_yuz'] = 1; return M.giydir(o, 'yun', renk_ozn='boya', kir=.2)


@parca('artik')
def saman(k):
    """Saman demeti: ortadan bağlı, dağılmış (ateş ayrı konur)"""
    A = Alan((-.75, -.55, -.03), (.75, .55, .75), .009); A.ekle(elips((0, 0, .20), (.60, .40, .27))); A.ekle(elips((.10, .05, .38), (.33, .26, .22)), .05); A.ekle(elips((-.35, .1, .12), (.32, .30, .16)), .05); A.kabart(lambda x, y, z: .012 * gurultu(x, y, z, 16, 4, 3)); A.kes(yarim((0, 0, -.01), (0, 0, 1))); L = [alan_koy('yigin', A, k, 'yun', renk=(.25, .175, .070), kir=.3)]; me = L[0].data; P = np.empty(len(me.vertices) * 3, np.float32); me.vertices.foreach_get('co', P); P = P.reshape(-1, 3)
    return L + [_saman('tel', k, 5200, None, 5, lambda r: P[r.integers(len(P))] * (1 + .03 * r.normal())) if False else _saman('tel', k, 5200, ((0, 0, 0), (1, 1, 1)), 5, lambda r: P[r.integers(len(P))] + r.normal(size=3) * .012), _saman('dag', k, 900, ((-1.1, -.85, .004), (1.1, .85, .022)), 6)]


# ================================================================ kıyı takımı
def _govde(ad, k, boy, en, der, sira=9, sil=None, egriler=True, renk=(.135, .092, .058)):
    """Bindirme kaplamalı tekne gövdesi: x boyunca, omurga altı z = 0. sil(u, v): kopuk yer"""
    B = lambda u: en * max(0, 1 - abs(2 * u - 1) ** 2.5) ** .72; S = lambda u: der * (1 + .85 * abs(2 * u - 1) ** 2.6); K = lambda u: .02 + der * 1.15 * abs(2 * u - 1) ** 7
    def P(u, v): t = v * math.pi / 2; return np.array([(u - .5) * boy + (v - .3) * .10 * boy * (2 * u - 1) ** 5, B(u) * math.sin(t) ** .82, K(u) + (S(u) - K(u)) * (1 - math.cos(t)) ** .92])
    def N(u, v): e = 1e-3; a = P(min(1, u + e), v) - P(max(0, u - e), v); b = P(u, min(1, v + e)) - P(u, max(0, v - e)); n = np.cross(a, b); n /= np.linalg.norm(n) + 1e-12; return n if n[1] - n[2] * .4 > 0 else -n
    L = []
    for s in (-1, 1):
        for j in range(sira):
            v0, v1 = max(.03, j / sira - .018), (j + 1) / sira
            def tahta_(a, b): u = .012 + .976 * a; v = v0 + (v1 - v0) * b; p = P(u, v) + N(u, v) * (.024 * (1 - b) + .003); return p[0], s * p[1], p[2]
            o, uv = ag.yuzey(f'{ad}_kap{s}{j}', tahta_, 130, 3, k, sil=(lambda a, b, j=j, s=s: sil(a, (j + .5) / sira, s)) if sil else None, kalin=.021); L.append(M.giydir(o, 'ahsap', renk=tuple(c * (.85 + .3 * ((j * 7 + s) % 5) / 5) for c in renk), uv=uv * [boy, .16], eksen=0, kir=.5, asinma=.45, tohum=j))
    if egriler:
        for i in range(15):
            u = .07 + .86 * i / 14; pts = [P(u, abs(v)) * [1, 1 if v > 0 else -1, 1] - N(u, abs(v)) * [1, 1 if v > 0 else -1, 1] * .035 for v in np.linspace(-1.0, 1.0, 25)]; o, uv = tup(f'{ad}_egri{i}', pts, .034, k, 8); L.append(M.giydir(o, 'ahsap', renk=renk, uv=uv, kir=.5))
    us = np.linspace(.0, 1, 60); om = [P(u, 0) + [0, 0, -.035] for u in us]; o, uv = tup(ad + '_omurga', om, .058, k, 8); L.append(M.giydir(o, 'ahsap', renk=renk, uv=uv, kir=.5))
    for s, u0 in ((-1, 0.0), (1, 1.0)): a = P(u0, 0); b = P(u0, 1); o, uv = tup(f'{ad}_bas{s}', egri([a, a * .4 + b * .6 + [s * .05, 0, 0], b + [s * .10, 0, .10], b + [s * .06, 0, der * .55]], 8), np.linspace(.062, .046, 25), k, 10); L.append(M.giydir(o, 'ahsap', renk=renk, uv=uv, kir=.4))
    for s in (-1, 1):
        kp = [P(u, 1) * [1, s, 1] + [0, 0, .015] for u in np.linspace(.01, .99, 80) if not (sil and sil(u, .97, s))]
        if len(kp) > 6: o, uv = tup(f'{ad}_kup{s}', kp, .042, k, 8); L.append(M.giydir(o, 'ahsap', renk=renk, uv=uv, kir=.4))
    return L, P


def _yelken(ad, k, W, H, ust, tohum=3, sis=.5, yon=1):
    X, Y = np.linspace(0, 1, 141), np.linspace(0, 1, 171); G = gurultu(np.tile(X, 171) * 1.3, np.repeat(Y, 141), np.zeros(141 * 171), 7, tohum, 4).reshape(171, 141); alt = .80 + .20 * gurultu(X, X * 0, X * 0, 8, tohum + 2, 3) - .34 * np.exp(-((X - .30) / .055) ** 2) - .22 * np.exp(-((X - .78) / .035) ** 2)
    def f(a, b): q = math.sin(math.pi * a) * math.sin(math.pi * min(1, b * .9)) * sis; return tuple(np.array(ust) + [(a - .5) * W * (1 - .08 * b), yon * (q + .10 * math.sin(a * 21 + b * 4) * b + .05 * math.sin(a * 40)), -b * H - .05 * math.sin(math.pi * a * 6) ** 2 * (1 - b)])
    def y(a, b): i, j = int(a * 140), int(b * 170); return b > alt[i] or G[j, i] > .80 - .20 * b
    o, uv = ag.yuzey(ad, f, 140, 170, k, sil=y, kalin=.004); C = np.where((uv[:, :1] * 7).astype(int) % 2 == 0, (.27, .040, .028), (.43, .37, .27)); o.data.attributes.new('boya', 'FLOAT_COLOR', 'POINT').data.foreach_set('color', np.c_[C, np.ones(len(C))].astype(np.float32).ravel()); return M.giydir(o, 'yun', uv=uv * [W, H], renk_ozn='boya', kir=.5)


@parca('kiyi')
def yelkenli(k):
    """Karaya çekilmiş yelkenli: 9 m, bindirme kaplama, tek direk, yırtık yelken"""
    L, P = _govde('yt', k, 9.0, 1.25, 1.05); dr = np.array([.35, 0, .10])
    for i in range(6): u = .20 + .60 * i / 5; p = P(u, .80); L.append(tahta(f'yot{i}', (.24, p[1] * 1.94, .045), k, T((p[0], 0, p[2])), eksen=1, tohum=i))
    L.append(sirik('ydirek', dr, dr + [0, 0, 6.4], .098, .055, k, tohum=2, n=18, renk=(.21, .145, .085))); ust = dr + np.array([0, .13, 5.75]); L.append(sirik('yseren', ust + [-2.05, 0, .16], ust + [2.05, 0, -.16], .050, .046, k, tohum=3, renk=(.19, .13, .078))); L.append(_yelken('yyel', k, 3.85, 3.7, ust + [0, .07, -.06]))
    for a, b in (((-4.2, 0, 2.05), 6.3), ((4.35, 0, 2.05), 6.3), ((-.9, 1.18, 1.10), 6.1), ((-.9, -1.18, 1.10), 6.1), ((1.6, 1.12, 1.12), 6.1), ((1.6, -1.12, 1.12), 6.1)): t = dr + [0, 0, b]; a = np.array(a, float); L += halat(f'yip{a[0]}{a[1]}', [a, a * .5 + t * .5 - [0, 0, .10], t], .015, k, adim=7)
    for x, s in ((-1.95, -1), (1.95, 1)): u = ust + [x, 0, 0]; L += halat(f'yisk{s}', [u, u * .5 + np.array([s * 1.6, .85, 1.1]) * .5 + [s * .25, .3, -.35], (s * 1.6, 1.05, 1.12)], .013, k, adim=7)
    return yerles(L, T((0, 0, -.16)) @ R(11, 'X') @ R(-2.5, 'Y'))


@parca('kiyi')
def kirik_tekne(k):
    """Ortadan kopmuş gövde: kaburgaları açıkta"""
    g = np.random.default_rng(3).random((2, 9)) * .16
    def sil(a, v, s): j = min(8, int(v * 9)); return a > .56 + g[(s + 1) // 2, j] - .10 * v or (s == 1 and .20 < a < .34 + g[0, j] and .42 < v < .80)
    L, P = _govde('kt', k, 7.2, 1.15, .95, sil=sil); L.append(sirik('ktd', (-.6, .1, .15), (-.35, .45, 2.05), .080, .072, k, tohum=5, n=16, kirik=.34)); L += [tahta(f'ktp{i}', (1.3 + .3 * i, .17, .024), k, T((1.9 + i * .35, -.9 + .75 * i, .16)) @ R(20 - 38 * i, 'Z') @ R(5, 'Y'), tohum=i, kirik=(1, -1), renk=(.135, .092, .058)) for i in range(4)]
    return yerles(L, T((0, 0, -.22)) @ R(-19, 'X'))


@parca('kiyi')
def varil(k):
    L, n = [], 18; H, r0 = .86, .285
    for i in range(n):
        def f(a, b, i=i): w = (i + .03 + .94 * a) / n * 2 * math.pi; q = r0 + .058 * math.sin(math.pi * b) ; return math.cos(w) * q, math.sin(w) * q, b * H
        o, uv = ag.yuzey(f'vt{i}', f, 5, 22, k, kalin=.020); L.append(M.giydir(o, 'ahsap', renk=(.165, .105, .058), uv=uv * [.10, H], kir=.4, asinma=.45, tohum=i))
    for z in (.05, .20, H - .20, H - .05): q = r0 + .058 * math.sin(math.pi * z / H) + .0125; o, _ = ag.yuzey(f'vc{z}', lambda a, b, q=q, z=z: (math.cos(a * 2 * math.pi) * q, math.sin(a * 2 * math.pi) * q, z + (b - .5) * .042), 72, 2, k, cu=True, kalin=.005); L.append(M.giydir(o, 'demir'))
    for z in (.045, H - .045):
        for i in range(4):          # kapak: dört tahta, daireye kesilmiş
            y0, y1 = (i - 2) * .142, (i - 1) * .142 - .004; w = lambda y: math.sqrt(max(0, .284 ** 2 - y * y)); o, uv = ag.yuzey(f'vk{z}{i}', lambda a, b, y0=y0, y1=y1, z=z: ((2 * a - 1) * w(y0 + (y1 - y0) * b), y0 + (y1 - y0) * b, z), 16, 8, k, kalin=.018); L.append(M.giydir(o, 'ahsap', renk=(.165, .105, .058), eksen=0, kir=.4, asinma=.45, tohum=i))
    return L


@parca('kiyi')
def halat_kangal(k):
    P = []; r = np.random.default_rng(2)
    for i in range(0, 5 * 40): w = i / 40 * 2 * math.pi; P.append((math.cos(w) * (.27 + .012 * math.sin(i * .9)), math.sin(w) * (.27 + .012 * math.sin(i * .7)), .026 + .040 * i / 40 + .006 * math.sin(i * .23)))
    P += [(.36, .10, .16), (.46, .22, .03), (.62, .24, .024), (.82, .10, .024), (1.02, .16, .024)]; return halat('kang', egri(P, 2), .024, k, adim=5)


@parca('kiyi')
def balya(k):
    A = Alan((-.52, -.36, -.03), (.52, .36, .58), .0065); A.ekle(kutu((0, 0, .26), (.42, .27, .24), .10))
    for x in (-.17, .17): A.cikar(zincir_([(x, -.285, .26), (x, -.27, .50), (x, 0, .518), (x, .27, .50), (x, .285, .26), (x, .27, .02), (x, 0, .008), (x, -.27, .02), (x, -.285, .26)], .020), .045)
    A.kabart(lambda x, y, z: .011 * gurultu(x, y, z, 6, 4, 3) + .004 * (1 - 2 * np.abs(gurultu(x * 2, y, z, 14, 5, 2)))); A.kes(yarim((0, 0, .002), (0, 0, 1))); L = [alan_koy('bez', A, k, 'yun', renk=(.30, .235, .145), kir=.5)]
    for x in (-.17, .17): L += halat(f'bip{x}', [(x, -.268, .26), (x, -.255, .47), (x, 0, .494), (x, .255, .47), (x, .268, .26), (x, .255, .03), (x, 0, .012), (x, -.255, .03), (x, -.268, .25)], .013, k)
    return L


# ================================================================ komut satırı
def kaydet(grup, cikti, secili=None):
    import time
    bpy.ops.wm.read_factory_settings(use_empty=True); k = bpy.data.collections.new('savas'); bpy.context.scene.collection.children.link(k); Y = set()
    for ad, (g, f) in PARCA.items():
        if g != grup or (secili and ad not in secili): continue
        t = time.time(); o = birlestir(f(k), ad, k); print('PARCA', ad, len(o.data.polygons), 'yüz', [round(x, 2) for x in o.dimensions], '%.1f sn' % (time.time() - t), flush=True); Y.add(o)
    bpy.data.libraries.write(cikti, Y); print('KAYIT', cikti, len(Y))


if __name__ == '__main__':
    A_ = dict(x.split('=', 1) for x in sys.argv[sys.argv.index('--') + 1:]); kaydet(A_['grup'], A_['cikti'], set(A_['sec'].split(',')) if 'sec' in A_ else None)
