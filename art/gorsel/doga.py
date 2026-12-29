"""Haritanın doğası: ladin, meşe, huş, kuru ağaç, çalı, kaya. Ağacın yeri ve boyu haritanın kendi kurucusundan gelir (art/world/continent.py);
burada yalnız model vardır. Bir ağaç = tek ağ, birden çok malzeme; harita onu nokta başına kopyalar. Ölçü birimi: s = 1 ağacı (ladin 1,58 m, meşe 1,45 m)."""
import contextlib, math
import bpy
import numpy as np
import malzeme as M
import orgu as Q
import kaya_kitapligi as KU
from orgu import Yapi, blok, boru, direk, eksen, kaya, kiris, ot, _oz, _donel

TAU = 2 * math.pi
ss = KU.ss


# ---------------------------------------------------------------- malzemeler
def _vek(b, ad): n = b.n('ShaderNodeAttribute'); n.attribute_name = ad; return n.outputs['Vector']


def _ornek(b, ad='gcol'): n = b.n('ShaderNodeAttribute'); n.attribute_type = 'INSTANCER'; n.attribute_name = ad; return n.outputs['Color']


def _carp_renk(b, x, y): return b.renk(1.0, x, y, 'MULTIPLY')
def _gri(b, x): return b.birlestir(x, x, x)


def _kar_ort(b, sh, miktar, esik=(.18, .62), gur=5.5):
    """Yukarı bakan yüzeye kar: sh gölgelendiricisinin üstüne karışır"""
    g = b.n('ShaderNodeNewGeometry'); nz = b.xyz(g.outputs['Normal'])[2]; n = b.gurultu(b.yer(), gur, 5, .62); f = b.carp(b.ara(b.topla(nz, b.carp(b.cikar(n, .5), .8)), *esik), miktar)
    k = b.n('ShaderNodeBsdfPrincipled'); k.inputs['Base Color'].default_value = (.83, .87, .94, 1); k.inputs['Roughness'].default_value = .75
    q = b.n('ShaderNodeMixShader'); b.koy(q.inputs[0], f); b.nt.links.new(sh, q.inputs[1]); b.nt.links.new(k.outputs[0], q.inputs[2]); return q.outputs[0]


KAR = {'spring': 0.0, 'summer': 0.0, 'autumn': 0.0, 'frost': .34, 'winter': .80}
# (iç yaprak, dış yaprak): öbek başı renk (gcol) bunun üstüne çarpılır
IGNE = {'spring': ((.020, .058, .022), (.150, .275, .085)), 'summer': ((.020, .054, .020), (.140, .245, .072)), 'autumn': ((.022, .050, .020), (.150, .215, .068)), 'frost': ((.026, .050, .032), (.165, .215, .130)), 'winter': ((.024, .044, .034), (.105, .160, .110))}
YAPRAK = {'spring': (.40, 1.95), 'summer': (.34, 1.95), 'autumn': (.36, 1.50), 'frost': (.40, 1.30), 'winter': (.4, 1.0)}


def _yapraklik(ad, mevsim, igne):
    """Yaprak: gölgelemesi yaprağın kendi yüzüyle taç kabuğunun yönü arasında; uzaktan yumuşak hacim, yakından tek tek yaprak"""
    b = M.Dugum(ad); on, iki, leke, z, yan, _ = _oz(b)
    if igne: c = b.renk(on, *IGNE[mevsim]); c = b.acik(c, b.sayi(leke, .62, 1.30)); c = _carp_renk(b, c, _ornek(b))
    else: lo, hi = YAPRAK[mevsim]; c = _carp_renk(b, _ornek(b), _gri(b, b.sayi(on, lo, hi))); c = b.acik(c, b.sayi(leke, .68, 1.28))
    v = b.n('ShaderNodeVectorTransform'); v.vector_type = 'NORMAL'; v.convert_from, v.convert_to = 'OBJECT', 'WORLD'; b.nt.links.new(_vek(b, 'boya'), v.inputs[0])
    g = b.n('ShaderNodeNewGeometry'); m = b.n('ShaderNodeMix'); m.data_type = 'VECTOR'; m.inputs['Factor'].default_value = .66; V = [i for i in m.inputs if i.type == 'VECTOR']; b.nt.links.new(g.outputs['Normal'], V[0]); b.nt.links.new(v.outputs[0], V[1])
    k = b.n('ShaderNodeVectorMath'); k.operation = 'NORMALIZE'; b.nt.links.new([o for o in m.outputs if o.type == 'VECTOR'][0], k.inputs[0]); N = k.outputs[0]
    b.bsdf('Base Color', c); b.bsdf('Roughness', .62); b.bsdf('Specular IOR Level', .22); b.nt.links.new(N, b.bs.inputs['Normal'])
    t = b.n('ShaderNodeBsdfTranslucent'); b.koy(t.inputs[0], c); q = b.n('ShaderNodeMixShader'); q.inputs[0].default_value = .20 if igne else .30; b.nt.links.new(b.bs.outputs[0], q.inputs[1]); b.nt.links.new(t.outputs[0], q.inputs[2]); sh = q.outputs[0]
    if KAR[mevsim]:          # kar tacın üstünde ve dalların ucunda birikir: yaprağın değil, tacın yönü belirler
        n = b.gurultu(b.yer(), 4.2, 4, .6); nz = b.xyz(v.outputs[0])[2]; f = b.carp(b.ara(b.topla(b.topla(nz, b.carp(b.cikar(n, .5), 1.1)), b.carp(b.cikar(leke, .5), .5)), .10, .62), KAR[mevsim]); k2 = b.n('ShaderNodeBsdfPrincipled'); k2.inputs['Base Color'].default_value = (.82, .87, .95, 1); k2.inputs['Roughness'].default_value = .7; b.nt.links.new(N, k2.inputs['Normal'])
        q = b.n('ShaderNodeMixShader'); b.koy(q.inputs[0], f); b.nt.links.new(sh, q.inputs[1]); b.nt.links.new(k2.outputs[0], q.inputs[2]); sh = q.outputs[0]
    b.nt.links.new(sh, b.cik.inputs['Surface']); return b.m


def _kabuk(ad, mevsim, a, c_, hus=False):
    b = M.Dugum(ad); on, iki, leke, z, yan, _ = _oz(b); y = b.gurultu(b.yer((13, 13, 1.7)), 1.0, 6, .66, .3); i = b.gurultu(b.yer(), 38, 5, .7); c = b.renk(b.ara(y, .32, .66), a, c_)
    if hus: s = b.gurultu(b.yer((3.0, 3.0, 26)), 1.0, 4, .6); c = b.renk(b.ara(s, .56, .64), c, (.030, .026, .022))
    c = b.renk(b.carp(b.ara(i, .4, .8), .35), c, (.10, .11, .05)); b.bsdf('Base Color', c); b.bsdf('Roughness', .9); b.bsdf('Specular IOR Level', .2); b.nt.links.new(b.kabart(b.topla(y, b.carp(i, .3)), .012, .8), b.bs.inputs['Normal'])
    b.nt.links.new(_kar_ort(b, b.bs.outputs[0], KAR[mevsim], (.05, .45)) if KAR[mevsim] else b.bs.outputs[0], b.cik.inputs['Surface']); return b.m


def karla(m, mevsim, esik=(.18, .62), gur=5.5):
    """Hazır bir malzemenin (kaya, ahşap, taş) mevsim kopyası: kırağıda yer yer, kışın üstü karlı"""
    if not KAR[mevsim]: return m
    ad = f'{m.name}_{mevsim}'; k = bpy.data.materials.get(ad)
    if k: return k
    k = m.copy(); k.name = ad; b = M.Dugum.__new__(M.Dugum); b.m, b.nt = k, k.node_tree; b.cik = next(n for n in b.nt.nodes if n.type == 'OUTPUT_MATERIAL' and n.is_active_output); b.bs = b._yer = b._uv = None
    e = b.cik.inputs['Surface'].links[0].from_socket; b.nt.links.new(_kar_ort(b, e, KAR[mevsim], esik, gur), b.cik.inputs['Surface']); return k


KABUK = {'kabuk_husd': ((.115, .080, .062), (.270, .205, .165), False), 'kabuk_cam': ((.060, .036, .022), (.190, .118, .074), False), 'kabuk_mese': ((.052, .040, .030), (.200, .158, .118), False), 'kabuk_hus': ((.50, .47, .42), (.80, .77, .71), True), 'kabuk_kuru': ((.110, .094, .078), (.330, .295, .255), False)}


def doga_mal(ad, mevsim):
    """Malzeme adı → o mevsimin malzemesi"""
    k = f'DG_{ad}_{mevsim}'; m = bpy.data.materials.get(k)
    if m: return m
    if ad in ('igne', 'tac'): return _yapraklik(k, mevsim, ad == 'igne')
    if ad in KABUK: return _kabuk(k, mevsim, *KABUK[ad])
    return karla(Q.mal(ad), mevsim)


# ---------------------------------------------------------------- ağ
def tek_ag(Y, mevsim, ad):
    """Yapi içindeki bütün parçalar → tek ağ, malzeme yuvalı (haritadaki kopyalama tek nesne ister)"""
    me = bpy.data.meshes.new(ad); P, F, MI, YE, A, C, n = [], [], [], [], [], [], 0
    for i, (m, b) in enumerate(Y.B.items()):
        v = np.concatenate(b['V']); f = np.concatenate(b['F']) + n; P.append(v); F.append(f); MI.append(np.full(len(f), i)); YE += b['Y']; A += b['A']; C += b['C']; n += len(v); me.materials.append(doga_mal(m, mevsim))
    P, F, MI, YE, A, C = np.concatenate(P), np.concatenate(F), np.concatenate(MI), np.concatenate(YE), np.concatenate(A), np.concatenate(C); m = len(F)
    me.vertices.add(n); me.vertices.foreach_set('co', P.astype(np.float32).ravel()); me.loops.add(m * 4); me.loops.foreach_set('vertex_index', F.astype(np.int32).ravel()); me.polygons.add(m); me.polygons.foreach_set('loop_start', np.arange(0, m * 4, 4, dtype=np.int32))
    me.polygons.foreach_set('use_smooth', np.ones(m, bool)); me.polygons.foreach_set('material_index', MI.astype(np.int32)); me.update(calc_edges=True); T = me.attributes
    T.new('yer', 'FLOAT_VECTOR', 'POINT').data.foreach_set('vector', YE.astype(np.float32).ravel()); T.new('oz', 'FLOAT_VECTOR', 'POINT').data.foreach_set('vector', A.astype(np.float32).ravel())
    T.new('oz2', 'FLOAT_VECTOR', 'POINT').data.foreach_set('vector', np.stack([P[:, 2], P[:, 2] * 0, P[:, 2] * 0], 1).astype(np.float32).ravel()); T.new('boya', 'FLOAT_VECTOR', 'POINT').data.foreach_set('vector', C.astype(np.float32).ravel())
    return me


def birim(v): return v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-9)


def yaprak_ser(Y, mat, C, D, boy, en, tac, on, leke, kivrik=.0):
    """C (n×3) yaprak dibi, D yönü, tac gölgeleme yönü: her yaprak bir dörtgen"""
    g = Y.r; n = len(C); D = birim(D); a = birim(np.cross(D, g.normal(size=(n, 3)))); boy, en = np.broadcast_to(boy, n)[:, None], np.broadcast_to(en, n)[:, None]
    V = np.stack([C, C + D * boy * .52 + a * en * .5, C + D * boy, C + D * boy * .52 - a * en * .5], 1).reshape(-1, 3); r = lambda x: np.repeat(np.broadcast_to(x, n), 4)
    Y.ekle(mat, V, np.arange(n * 4).reshape(-1, 4), V, r(on), .5, r(leke), boya=np.repeat(birim(tac), 4, 0), dus=False)


# ---------------------------------------------------------------- ladin
def cam(Y, h=1.58, R=.50, sik=1.0, seyrek=0.0):
    """Ladin: katlara dizili sarkan dallar, yan sürgünler, tek tek iğneler. seyrek: eksik dal oranı (yaşlı ağaç)"""
    g = Y.r; e = np.array([g.normal() * .025, g.normal() * .025, 1.0]); t = np.linspace(0, 1, 9); G = np.outer(t * h * .985, e) + np.stack([.008 * np.sin(t * 5 + g.random() * 6), .008 * np.cos(t * 4), 0 * t], 1); boru(Y, 'kabuk_cam', G - [0, 0, .06], .052 * (1 - t) ** .85 + .004, 9)
    for a in g.random(5) * TAU: boru(Y, 'kabuk_cam', np.array([[0, 0, .07], [math.cos(a) * .06, math.sin(a) * .06, .015], [math.cos(a) * .12, math.sin(a) * .12, -.03]]), np.array([.034, .022, .010]), 6)
    CD, DD, TD, ON, LK, dallar = [], [], [], [], [], 0; z, kat = .13 * h, 0
    while z < h * .965:
        f = z / h; prof = min(1.0, .80 + 1.5 * (f - .08)) * (1 - max(f - .10, 0) / .90) ** .92; L0 = R * prof + .018; nb = 9 if f < .5 else 8 if f < .75 else 6; a0 = g.random() * TAU
        for k in range(nb):
            if g.random() < seyrek * (1.25 - f): continue
            a = a0 + (k + g.normal() * .16) * TAU / nb; L = L0 * (.76 + .36 * g.random()); u = np.array([math.cos(a), math.sin(a), 0]); w = np.array([-u[1], u[0], 0]); kz = z + g.normal() * .012 * h
            yuk = -.16 + 1.0 * f ** 1.6; sark = .74 * (1 - f) + .10; m = 9; q = np.linspace(0, 1, m); D = np.outer(q * L, u) + np.outer(.05 * L * np.sin(q * 3 + g.random() * 6), w); D[:, 2] = kz + L * (yuk * q - sark * q ** 2 * .62 + .20 * q ** 4 * (1 - f)); D += np.outer(np.full(m, kz / h * h * .985), [e[0], e[1], 0])
            boru(Y, 'kabuk_cam', D[:7], np.linspace(.0105, .003, 7) * (.5 + L / R * .6), 4); dallar += 1; T = birim(np.gradient(D, axis=0))
            # sürgünler: dalın iki yanına, uca doğru kısalır; üstünde iğneler
            ns = max(4, int(L / .017 * sik)); s = np.linspace(.12, 1.0, ns); P = np.stack([np.interp(s, q, D[:, i]) for i in range(3)], 1); Ts = birim(np.stack([np.interp(s, q, T[:, i]) for i in range(3)], 1)); yn = np.where(np.arange(ns) % 2 == 0, 1.0, -1.0)
            ls = (.40 * L * (1 - s) ** .75 * (.35 + .65 * np.minimum(1, s / .3)) + .030) * (.8 + .4 * g.random(ns)); S = birim(Ts * .62 + np.outer(yn, w) * .85 + np.stack([0 * s, 0 * s, -.18 - .25 * (1 - f) * g.random(ns)], 1)); S = np.concatenate([S, Ts[-3:]]); P = np.concatenate([P, P[-3:]]); ls = np.concatenate([ls, [.05, .045, .04]])
            ni = np.maximum(5, (ls / .0052 * sik).astype(int)); j = np.repeat(np.arange(len(P)), ni); v = np.concatenate([np.linspace(0, 1, i) for i in ni]); n = len(j); C = P[j] + S[j] * (v * ls[j])[:, None] + np.stack([0 * v, 0 * v, -.10 * ls[j] * v ** 2], 1)
            r = g.normal(size=(n, 3)); r -= S[j] * (r * S[j]).sum(1)[:, None]; r = birim(r); r[:, 2] = r[:, 2] * .55 + .15; CD.append(C); DD.append(S[j] * .62 + r * .72); d = np.linalg.norm(C[:, :2], axis=1) / (R * prof + .05); ON.append(np.clip(d * .72 + .42 * r[:, 2] + .05, 0, 1) ** 1.1)
            y = birim(np.concatenate([C[:, :2] - np.outer(C[:, 2], e[:2]), np.full((n, 1), .0)], 1)); y[:, 2] = .42 + .9 * r[:, 2]; TD.append(y); LK.append(np.full(n, np.clip(.5 + .22 * g.normal(), 0, 1)) + g.normal(size=n) * .10)
        z += h * (.054 - .020 * f) / sik ** .5; kat += 1
    C, D, T, O_, K = (np.concatenate(i) for i in (CD, DD, TD, ON, LK)); n = len(C); yaprak_ser(Y, 'igne', C, D, .026 + .012 * g.random(n), .0075, T, O_, np.clip(K, 0, 1)); return n


# ---------------------------------------------------------------- yapraklı ağaç
def _egri(a, b, yuk, n=7, g=None, oyna=.03):
    t = np.linspace(0, 1, n)[:, None]; m = (a + b) / 2 + np.array([0, 0, yuk]); P = (1 - t) ** 2 * a + 2 * t * (1 - t) * m + t ** 2 * b
    if g is not None: P[1:-1] += g.normal(size=(n - 2, 3)) * oyna * np.linalg.norm(b - a)
    return P


def yaprakli(Y, h=1.45, R=.50, kabuk='kabuk_mese', lob=13, yaprak=1.0, taban=.44, egik=.05, boy=.040, dar=1.0, dal_kal=1.0, dolu=1.0):
    """Gövde → kalın dallar → ince dallar → sürgünler; yaprak öbekleri dal uçlarında. dolu=0: çıplak (kış), ara değer: dökülmüş"""
    g = Y.r; eg = np.array([g.normal() * egik, g.normal() * egik, 0]); t = np.linspace(0, 1, 9); ust = h * (taban + .14); G = np.outer(t, [eg[0], eg[1], ust]) + np.stack([.018 * np.sin(t * 4.4 + g.random() * 6) * t, .018 * np.cos(t * 3.7 + g.random() * 6) * t, 0 * t], 1); G[0, 2] = -.06
    ince = 'kabuk_mese' if dolu > .5 or kabuk != 'kabuk_hus' else 'kabuk_husd'; r0 = .054 * dal_kal; boru(Y, kabuk, G, r0 * (1 - .52 * t) * (1 + .75 * np.exp(-t * 9)), 11)
    for a in g.random(6) * TAU: boru(Y, kabuk, np.array([[0, 0, .08], [math.cos(a) * .075, math.sin(a) * .075, .018], [math.cos(a) * .15, math.sin(a) * .15, -.03]]), np.array([.040, .026, .012]) * dal_kal, 6)
    # taç: üst üste binen yaprak kümeleri
    zc, rz = h * (taban + 1.02) / 2 + .02, h * (1.0 - taban) / 2; L = []
    for i in range(lob):
        f = (i + .5) / lob; ph = math.acos(1 - 1.72 * f); a = i * 2.39996 + g.normal() * .25; k = .62 + .24 * g.random(); L.append((eg * 1.0 + [math.sin(ph) * math.cos(a) * R * dar * k, math.sin(ph) * math.sin(a) * R * dar * k, zc + math.cos(ph) * rz * (.60 + .20 * g.random())], (.155 + .105 * g.random()) * (R * dar + rz) / .92))
    L.append((eg + [0, 0, zc], .25)); C, D, T, O_, K = [], [], [], [], []; kar = []
    for i, (c, r) in enumerate(L):
        c = np.array(c); q = .42 + .5 * g.random(); b = np.array([np.interp(q, t, G[:, k]) for k in range(3)]); P = _egri(b, c, .05 + .05 * g.random(), 8, g, .02); rr = r0 * .50 * (.7 + .5 * g.random()); boru(Y, kabuk, P, np.linspace(rr, rr * .34, 8), 7); m = 11
        U = birim(g.normal(size=(m, 3)) + [0, 0, .35] + birim(c - [eg[0], eg[1], zc]) * .5); uc = c + U * r * ((.62 + .35 * g.random(m)) if dolu <= .5 else (.45 + .28 * g.random(m)))[:, None]
        for u, p in zip(U, uc):
            k0 = P[int(4 + g.random() * 4) if g.random() < .8 else -1]; B = _egri(k0, p, .015, 5, g, .035); boru(Y, ince, B, np.linspace(rr * .32, .0022, 5), 4)
            for _ in range(5 if dolu <= .5 else 1):          # sürgünler: yaprak varken görünmez
                a_ = B[int(g.integers(2, 5))]; v = birim(u + g.normal(size=3) * .75 + [0, 0, .22]); l = .055 + .07 * g.random(); boru(Y, ince, np.array([a_, a_ + v * l * .55 + g.normal(size=3) * .006, a_ + v * l]), np.array([.0030, .0022, .0012]), 3)
        if dolu <= 0: continue
        n = int(1500 * yaprak * dolu * (r / .25) ** 2); d = birim(g.normal(size=(n, 3))); ob = 1 + .30 * Q.gurultu(d[:, 0] * 2.3 + i * 7, d[:, 1] * 2.3 + i, d[:, 2] * 2.3, 1.0, 3 + i, 2); q = g.random(n) ** .42; p = c + d * (r * ob * q)[:, None] * [1, 1, .84]
        v = d * .55 + g.normal(size=(n, 3)) * .62 + [0, 0, -.18]; dis = birim(p - [eg[0], eg[1], zc - .10]); C.append(p); D.append(v); T.append(d * .85 + dis * .34 + [0, 0, .12]); O_.append(np.clip(.02 + .72 * q ** 2 * (.45 + .55 * d[:, 2]) + .34 * np.clip((p[:, 2] - h * taban) / (h * (1 - taban)), 0, 1), 0, 1)); K.append(np.clip(.5 + .20 * g.normal() + .17 * g.normal(size=n), 0, 1))
    if not C: return 0
    C, D, T, O_, K = (np.concatenate(i) for i in (C, D, T, O_, K)); n = len(C); b = boy * (.75 + .5 * g.random(n)); yaprak_ser(Y, 'tac', C, D, b, b * .62, T, O_, K); return n


def cali(Y, R=.30, h=.30, dolu=1.0, n=1500):
    """Çalı: dipten çıkan dallar, 4-5 yaprak öbeği"""
    g = Y.r; C, D, T, O_, K = [], [], [], [], []
    for i in range(5):
        a = i * 2.4 + g.random(); r = R * (.44 + .18 * g.random()); c = np.array([math.cos(a) * R * .48 * (i > 0), math.sin(a) * R * .48 * (i > 0), h * (.42 + .26 * (i == 0) + .10 * g.random())])
        for _ in range(9): u = birim(g.normal(size=3) + [0, 0, .5]); boru(Y, 'kabuk_mese', _egri(np.array([c[0] * .3, c[1] * .3, -.02]), c + u * r * .8, .03, 5, g, .05), np.linspace(.0075, .0016, 5), 4)
        if dolu <= 0: continue
        m = int(n / 5 * dolu); d = birim(g.normal(size=(m, 3))); q = g.random(m) ** .45; p = c + d * (r * q)[:, None] * [1, 1, .85]; p[:, 2] = np.maximum(p[:, 2], .01); C.append(p); D.append(d * .6 + g.normal(size=(m, 3)) * .6); T.append(d + [0, 0, .25]); O_.append(np.clip(.15 + .8 * q ** 2 * (.5 + .5 * d[:, 2]) + .15, 0, 1)); K.append(np.clip(.5 + .22 * g.normal() + .15 * g.normal(size=m), 0, 1))
    if C: C, D, T, O_, K = (np.concatenate(i) for i in (C, D, T, O_, K)); b = .036 * (.7 + .5 * g.random(len(C))); yaprak_ser(Y, 'tac', C, D, b, b * .62, T, O_, K)


# ---------------------------------------------------------------- kaya
# Arazi taşı: in kayasıyla aynı taş, yosunu seyrek ve koyu (çayırdan açık durup kar gibi okunmasın)
Q.MAL['dagtasi'] = lambda: KU._kayalik('KI_dagtasi', .10, .85, ((.034, .056, .013), (.098, .132, .036)))


def _kaya_ata(Y, L, tohum, adim, k, kat, pur, kes=-.10, dus=True):
    b = max(float(np.abs(np.array(c)).max() + max(h) * 1.5) for c, h, _ in L); u = max(c[2] + max(h) * 1.4 for c, h, _ in L); f = KU.kayalar(L, k, tohum, kat, pur); V, F = KU.yuzey(f, (-b, -b, kes), (b, b, u), adim); Y.ekle('dagtasi', V, F, V, .5, 0.0, 0.0, dus=dus)


def kaya_kume(Y, tohum):
    """Yamaç taşı kümesi (s = 1: yarıçap ~.30 m)"""
    g = np.random.default_rng(tohum * 31 + 7); r = lambda: KU._rz(g.random() * 360) @ KU._ry(g.normal() * 12) @ KU._rx(g.normal() * 12); L = [((0, 0, .07), (.19 + .05 * g.random(), .16 + .04 * g.random(), .13 + .04 * g.random()), r())]
    for a in (g.random() * 6, g.random() * 6 + 2.0, g.random() * 6 + 4.0): q = .22 + .12 * g.random(); s = .06 + .06 * g.random(); L.append(((math.cos(a) * q, math.sin(a) * q, s * .45), (s * 1.25, s, s * .85), r()))
    _kaya_ata(Y, L, tohum, .0125, .02, .014, .020)


def falez(Y, tohum):
    """Kıyı kayalığı (birim: yarıçap 1, yükseklik 1): katmanlı ana kütle, omuzlar, dökülmüş taşlar"""
    g = np.random.default_rng(tohum * 53 + 3); L = [((0, 0, .40), (.62, .52, .52), KU._rz(g.random() * 360) @ KU._ry(g.normal() * 7)), ((.10 * g.normal(), .10 * g.normal(), .74), (.40, .34, .22), KU._rz(g.random() * 360) @ KU._ry(g.normal() * 9))]
    for k in range(5): a = k * TAU / 5 + g.random() * .7; q = .56 + .22 * g.random(); s = .22 + .14 * g.random(); L.append(((math.cos(a) * q, math.sin(a) * q, s * .75), (s * 1.25, s, s * (.9 + .8 * g.random())), KU._rz(math.degrees(a) + g.normal() * 20) @ KU._ry(g.normal() * 14)))
    for k in range(7): a = g.random() * TAU; q = .95 + .28 * g.random(); s = .06 + .07 * g.random(); L.append(((math.cos(a) * q, math.sin(a) * q, s * .3), (s * 1.3, s, s * .9), KU._rz(g.random() * 360)))
    _kaya_ata(Y, L, tohum, .030, .05, .045, .055, -.30)


def dag(Y, tohum):
    """Dağ kayalığı (birim: yarıçap ~1, yükseklik ~1): yan yatmış katman levhaları, sivri sırt, toprağa gömülü geniş taban, dibinde moloz"""
    g = np.random.default_rng(tohum * 71 + 19); don = g.random() * 360; L = []; yat = 26 + 16 * g.random()
    for k in range(5 + tohum % 2):
        t = (k - 2.4) / 2.6; b = (1.0 - .62 * abs(t) ** 1.2) * (.80 + .35 * g.random()); D = KU._rz(don) @ KU._rx(g.normal() * 9) @ KU._ry(yat + g.normal() * 7); c = KU._rz(don) @ np.array([t * .74, .12 * g.normal(), .30 * b])
        L.append((tuple(c), (.24 + .07 * g.random(), .40 + .16 * g.random(), .60 * b), D))
        if g.random() < .7: c = KU._rz(don) @ np.array([t * .80 + .1 * g.normal(), (.48 + .12 * g.random()) * (-1) ** k, .10]); L.append((tuple(c), (.20, .22, .30 + .16 * g.random()), KU._rz(don + g.normal() * 25) @ KU._ry(yat * .8 + g.normal() * 12)))
    L.append(((0, 0, -.22), (.86, .66, .30), KU._rz(don)))
    for k in range(9): a = g.random() * TAU; q = .92 + .36 * g.random(); s = .05 + .08 * g.random() ** 1.6; L.append(((math.cos(a) * q, math.sin(a) * q, s * .2), (s * 1.3, s, s * .85), KU._rz(g.random() * 360) @ KU._ry(g.normal() * 20)))
    _kaya_ata(Y, L, tohum + 40, .028, .035, .035, .070, -.50, 3400)


# ---------------------------------------------------------------- küçükler
def cakil(Y, tohum):
    """Dağınık çakıl ve yumruk taşı (yarıçap ~.35 m)"""
    g = np.random.default_rng(tohum + 77)
    for _ in range(11): a, q = g.random() * TAU, .36 * g.random() ** .6; Q.kaya(Y, math.cos(a) * q, math.sin(a) * q, .018 + .045 * g.random() ** 2.2, -.012)


def egrelti(Y):
    """Eğrelti ve yabani ot: kemerli saplar, iki yana yaprakçık"""
    g = Y.r; C, D, T, O_, K = [], [], [], [], []
    for i in range(11):
        a = i * TAU / 11 + g.normal() * .2; L = .16 + .12 * g.random(); u = np.array([math.cos(a), math.sin(a), 0]); w = np.array([-u[1], u[0], 0]); t = np.linspace(.12, 1, 13); P = np.outer(L * t, u) + np.outer(L * (1.15 * t - 1.05 * t ** 2.2), [0, 0, 1]); lk = g.random()
        for yn in (-1, 1): C.append(P); D.append(np.tile(w * yn + u * .45, (13, 1))); T.append(np.tile([0, 0, 1.0], (13, 1)) + u * .3); O_.append(.35 + .6 * t); K.append(np.full(13, lk))
    C, D, T, O_, K = (np.concatenate(i) for i in (C, D, T, O_, K)); t = np.clip(np.linalg.norm(C[:, :2], axis=1) / .28, 0, 1); yaprak_ser(Y, 'tac', C, D, .075 * (1 - t * .75), .026, T, O_, K)


def saz(Y):
    """Göl kıyısı sazı: dik, uzun yapraklar, birkaç kamış başı"""
    g = Y.r; ot(Y, 0, 0, 46, .34, .13); ot(Y, .10, .06, 26, .26, .09)
    for _ in range(6): a, q = g.random() * TAU, .14 * g.random(); x, y = math.cos(a) * q, math.sin(a) * q; h = .30 + .14 * g.random(); e = g.normal(size=2) * .03; boru(Y, 'ot', [(x, y, 0), (x + e[0], y + e[1], h)], .0035, 4); boru(Y, 'ahsap1', [(x + e[0], y + e[1], h - .03), (x + e[0], y + e[1], h + .05)], .011, 6)


def kutuk(Y, i):
    """Kesik kütük, yanında devrik gövde"""
    g = Y.r; direk(Y, (0, 0, -.05), (.01, 0, .15), .085, .072, 1, 14)
    for a in g.random(5) * TAU: boru(Y, 'ahsap1', np.array([[math.cos(a) * .05, math.sin(a) * .05, .07], [math.cos(a) * .12, math.sin(a) * .12, .02], [math.cos(a) * .20, math.sin(a) * .20, -.03]]), np.array([.036, .024, .008]), 6)
    if i % 2 == 0:
        a = g.random() * TAU; u = np.array([math.cos(a), math.sin(a), 0]); p = u * .30 + [0, 0, .055]; w = np.array([-u[1], u[0], 0]); direk(Y, p - w * .15, p + w * .72, .060, .044, 1, 13)
        for t in (.15, .40, .55): q = p + w * t; direk(Y, q, q + u * .10 * (-1) ** int(t * 10) + [0, 0, .11], .014, .008, 1, 7)


# ---------------------------------------------------------------- bölge süsleri
def _runisik():
    b = M.Dugum('KI_runisik'); b.nt.nodes.remove(b.bs); e = b.n('ShaderNodeEmission'); e.inputs[0].default_value = (.10, .52, 1.0, 1); e.inputs[1].default_value = 5.0; b.nt.links.new(e.outputs[0], b.cik.inputs['Surface']); return b.m


Q.MAL['runisik'] = _runisik
@contextlib.contextmanager
def yalniz_doku(Y):
    """İçindeki parçalar komutan gözünde ayrı ağ olmaz, altındaki yüzeyin dokusuna pişer"""
    D, Y.D = Y.D, None
    try: yield
    finally: Y.D = D


RUN = [[[(0, -.5), (0, .5)], [(0, .5), (.28, .22)], [(0, .12), (.28, -.16)]], [[(-.2, -.5), (-.2, .5)], [(.2, -.5), (.2, .5)], [(-.2, .15), (.2, -.15)]], [[(0, -.5), (0, .5)], [(-.25, .5), (0, .2), (.25, .5)]], [[(-.22, -.5), (0, .5), (.22, -.5)], [(-.12, -.1), (.12, -.1)]], [[(0, -.5), (0, .5)], [(-.25, .1), (.25, .35)], [(-.25, -.25), (.25, 0)]], [[(0, .5), (.25, .2), (0, -.1), (-.25, .2), (0, .5)], [(0, -.1), (-.22, -.5)], [(0, -.1), (.22, -.5)]]]


def dikili_tas(Y, x, y, h, en, bak, tohum, yatik=0.0, isik=True):
    """Yontma dikilitaş: üstü çatlak, yosunlu; bak yönüne oyulmuş, içi parlayan rün"""
    g = np.random.default_rng(tohum); D = KU._rz(math.degrees(bak) + 90 + g.normal() * 5) @ KU._ry(g.normal() * 3.5 + yatik) @ KU._rx(g.normal() * 3); k = .62; L = [(D @ [0, 0, h * .42], (en * .5, en * .5 * k, h * .52), D), (D @ [en * .05 * g.normal(), 0, h * .80], (en * .40, en * .42 * k, h * .20), D @ KU._ry(g.normal() * 10))]
    f = KU.kayalar(L, .05, tohum, .016, .020); b = h * abs(math.sin(math.radians(yatik))) + en * 1.3; V, F = KU.yuzey(f, (-b, -b, -.10), (b, b, h * 1.15), .0165); Y.ekle('kayalik', V + [x, y, 0], F, V, .5, 0.0, 0.0, dus=620)
    if not isik: return
    X, N, Z = D @ [1., 0, 0], D @ [0, -1., 0], D @ [0, 0, 1.]; s = en * .62; c0 = D @ [0, 0, h * .56]
    for cizgi in RUN[tohum % len(RUN)]:
        q = np.array(cizgi, float); m = 9; t = np.linspace(0, len(q) - 1, (len(q) - 1) * m + 1); P = np.stack([np.interp(t, range(len(q)), q[:, i]) for i in (0, 1)], 1); O_ = c0 + np.outer(P[:, 0] * s, X) + np.outer(P[:, 1] * s * 1.5, Z) + N * en * 1.2
        for _ in range(60): O_ = O_ - N * np.clip(f(O_[None, None].astype(np.float32))[0, 0], .0, .05)[:, None] * .8
        with yalniz_doku(Y): boru(Y, 'runisik', O_ + [x, y, 0], .0105, 6)


def rune_halkasi(Y, tohum):
    """Rün bölgesi: yedi dikilitaş, biri devrik; ortada yazılı sunak, taş döşeli halka"""
    g = np.random.default_rng(tohum + 5); R = 2.25
    for i in range(7):
        a = i * TAU / 7 + .35 + g.normal() * .06; x, y = math.cos(a) * R, math.sin(a) * R; bak = a if math.cos(a) - math.sin(a) * 0 and (math.cos(a) < 0 or math.sin(a) < 0) else a + math.pi          # rün kuşbakışına dönük yüze oyulur
        if i == 4: dikili_tas(Y, x, y, 1.15, .44, a + 1.2, tohum + i, 74.0, False); continue
        dikili_tas(Y, x, y, 1.45 + .55 * g.random(), .46 + .08 * g.random(), bak, tohum * 3 + i)
    # sunak
    _kaya_ata(Y, [((0, 0, .16), (.42, .34, .17), KU._rz(18)), ((0, 0, .36), (.50, .40, .07), KU._rz(18) @ KU._ry(2))], tohum, .015, .03, .012, .014, dus=520)
    t = np.linspace(0, TAU, 41)
    with yalniz_doku(Y):
        for r in (.26, .17): boru(Y, 'runisik', np.stack([np.cos(t) * r * 1.05, np.sin(t) * r * .86, 0 * t + .452], 1), .0095, 5)
        for a in np.arange(6) * TAU / 6 + .3: boru(Y, 'runisik', [(math.cos(a) * .18, math.sin(a) * .15, .452), (math.cos(a) * .27, math.sin(a) * .22, .452)], .0085, 5)
    Q.doseme(Y, -2.7, 2.7, -2.7, 2.7, lambda x, y: (lambda q: np.where(q > .75, np.exp(-((q - 1.65) / .34) ** 2) * .92, np.exp(-((q - .66) / .16) ** 2)))(np.hypot(x, y)), 'moloz', (.16, .30), .020)
    for _ in range(26): a, q = g.random() * TAU, 1.2 + 1.7 * g.random(); Q.kaya(Y, math.cos(a) * q, math.sin(a) * q, .02 + .05 * g.random() ** 2)


def maden_damari(Y, tohum):
    """Maden bölgesi: altın damarlı kayalık, kazı ağzı, cevher yığını"""
    import kamp; g = np.random.default_rng(tohum + 9)
    for (x, y, s, h, yt) in ((-.80, .80, .80, 1.30, 24), (.85, .75, .95, 1.60, -20), (.10, 1.35, .75, 1.20, 12)):
        L = [((x, y, -.05), (s * .80, s * .66, .28), KU._rz(g.random() * 360))]
        for k in range(5): t = (k - 2) / 2.3; b = 1 - .55 * abs(t); L.append(((x + t * s * .66, y + .10 * g.normal(), h * .42 * b), (s * .26, s * (.42 + .12 * g.random()), h * .60 * b), KU._rz(g.normal() * 14) @ KU._rx(g.normal() * 7) @ KU._ry(yt + g.normal() * 6)))
        for k in range(4): a = -2.6 + k * .8 + g.normal() * .15; L.append(((x + math.cos(a) * s * .72, y + math.sin(a) * s * .60, .12), (s * .22, s * .20, h * (.16 + .16 * g.random())), KU._rz(g.random() * 360) @ KU._ry(g.normal() * 16)))
        f = KU.kayalar(L, .035, tohum + int(s * 100), .032, .060); V, F = KU.yuzey(f, (x - 1.5, y - 1.5, -.12), (x + 1.5, y + 1.5, h * 1.35), .024); Y.ekle('dagtasi', V, F, V, .5, 0.0, 0.0, dus=1700)
        # damar: yüzeye gömülü iri altın topakları, çatlak boyunca eğri hatlar (kuşbakışına bakan yanda)
        for j in range(5):
            a = -math.pi / 2 - 1.15 + .52 * j + g.normal() * .15; m = 22; t = np.linspace(0, 1, m); e = np.array([-math.sin(a), math.cos(a)]); yan = (.16 * np.sin(t * 5 + j * 2) + .10 * np.cumsum(g.normal(size=m)) / math.sqrt(m) + (t - .5) * .5 * (-1) ** j) * s; O_ = np.stack([x + math.cos(a) * 1.6 + e[0] * yan, y + math.sin(a) * 1.6 + e[1] * yan, h * (.10 + .92 * t)], 1); n = np.array([-math.cos(a), -math.sin(a), -.16]); n /= np.linalg.norm(n)
            for _ in range(90): O_ = O_ + n * np.clip(f(O_[None, None].astype(np.float32))[0, 0], 0, .08)[:, None] * .8
            ic = np.abs(f(O_[None, None].astype(np.float32))[0, 0]) < .03
            for p in O_[ic & (g.random(m) < .9)]:
                D = np.linalg.qr(g.normal(size=(3, 3)))[0]; Q.blok(Y, 'altin', [(0, 0, 0)], [np.array([.072, .052, .044]) * (.55 + .75 * g.random(3))], eksen(p, *D), .010, (1, 1, 1), puruz=.009)
    kamp.cevher(Y, -.62, -.62, .38, 52, .26); kamp.cevher(Y, .85, -.45, .26, 28, .17); kamp.vagon(Y, .15, -.75); kamp.ray(Y, .15, -1.25, .10)
    for _ in range(22): a, q = g.random() * TAU, .8 + 1.5 * g.random(); Q.kaya(Y, math.cos(a) * q, math.sin(a) * q, .025 + .06 * g.random() ** 2)
    direk(Y, (-1.05, -.35, 0), (-.80, -.10, .52), .013, .012, 2, 8); boru(Y, 'demir', [(-1.02, -.02, .47), (-.82, -.10, .54), (-.60, -.22, .46)], np.array([.006, .016, .006]), 6)


def capulcu(Y, tohum):
    """Çapulcu ocağı: büyük ateş, eğri kazık çit, kafataslı direk, deri barınak, yağma yığını"""
    import kamp, cevre as CV; g = np.random.default_rng(tohum + 3)
    for a in np.arange(11) * TAU / 11: Q.kaya(Y, math.cos(a) * .42, math.sin(a) * .42, .085)
    for a in np.arange(8) * TAU / 8 + .2: direk(Y, (math.cos(a) * .34, math.sin(a) * .34, .01), (-math.cos(a) * .04, -math.sin(a) * .04, .26), .036, .028, 1, 9)
    V, F = Q._donel(np.array([.30, .24, .12, .003]), np.array([.006, .030, .055, .065]), 22, (0, 0)); Y.ekle('kor', V, F, V)
    for b, n in ((2.35, 9), (4.35, 9)):          # sağ yan açık: kurt ini o yandadır (server/blitz.js)
        for i in range(n):
            a = b + (i - n / 2) * .105; R = 2.35 + .07 * g.normal(); x, y = math.cos(a) * R, math.sin(a) * R; h = .85 + .40 * g.random(); e = .10 * g.normal(size=2); direk(Y, (x, y, -.08), (x + e[0], y + e[1], h), .060, .046, int(g.integers(3)), 9, sivri=.15)
        P = np.array([(math.cos(b + q) * 2.42, math.sin(b + q) * 2.42, .46 + .03 * math.sin(q * 9)) for q in np.linspace(-n * .055, n * .045, 9)]); boru(Y, 'halat', P, .015, 6)
    KU.totem(Y, -1.15, -1.30, -25, 1.15); KU.totem(Y, 1.35, -.95, 30, 1.0); KU.kaburga(Y, .55, -1.35, .4, 1.15); KU.k_kemik.__globals__['kafatasi'](Y, eksen((-.55, -1.05, .03), (.8, .6, 0), (.6, -.8, 0), (0, 0, 1)), 1.4, 1, .2)
    for x, y, a, L in ((.9, -.9, .5, .18), (-.9, -.6, 1.9, .15), (.2, -1.0, 2.7, .16), (-1.5, -.5, .3, .15)): KU.uzun_kemik(Y, x, y, a, L)
    for x, y, d in ((-1.20, .85, 40), (1.05, 1.05, -35)):          # deri barınak
        q = math.radians(d); c, s = math.cos(q), math.sin(q); R = lambda u, w, z: (x + u * c - w * s, y + u * s + w * c, z)
        for u in (-.42, .42): direk(Y, R(u, -.38, -.03), R(u, .03, .66), .018, .015, 1, 8); direk(Y, R(u, .38, -.03), R(u, -.03, .66), .018, .015, 1, 8)
        direk(Y, R(-.52, 0, .60), R(.52, 0, .60), .018, .016, 1, 8)
        for w in (-1, 1):
            U, T = np.meshgrid(np.linspace(-.46, .46, 13), np.linspace(0, 1, 11), indexing='ij'); sark = .035 * np.sin((U + .46) / .92 * math.pi * 3) * T + .05 * np.sin(T * math.pi); P = np.stack(R(U, w * (.02 + .40 * T + sark * .3), .615 - .56 * T - sark), -1).reshape(-1, 3); i, j = np.meshgrid(np.arange(12), np.arange(10), indexing='ij'); Q._bez(Y, P, np.stack([U.ravel(), T.ravel()], 1), np.tile((.155, .100, .058), (143, 1)) * (.8 + .4 * g.random((143, 1))), np.stack([i * 11 + j, (i + 1) * 11 + j, (i + 1) * 11 + j + 1, i * 11 + j + 1], -1).reshape(-1, 4))
    Q.fici(Y, .30, 1.35, .095, .25); Q.fici(Y, .52, 1.28, .085, .22, yatik=30); Q.sandik(Y, .05, 1.30, .26, .20, .17, 12); CV.cuval(Y, -.18, 1.22); CV.cuval(Y, -.28, 1.40, yatik=30); Q.odun(Y, -.95, -.05, 70, 4, .42, .036)


def kuyu(Y, tohum):
    """Tarla kuyusu: örme bilezik, çatı, çıkrık"""
    import cevre as CV; CV.p_kuyu(Y); [ot(Y, x, y, 20, .11, .05) for x, y in ((-.26, .08), (.05, .24), (.24, .14), (-.12, -.24))]; Q.kaya(Y, -.22, -.18, .045)


def degirmen(Y, tohum=0):
    """Yel değirmeninin gövdesi: moloz ayak, sıvalı ve ahşap kuşaklı daralan gövde, pedavra külah. Kanadı ayrı ağdır: degirmen_kanat"""
    import cevre as CV, kamp; Y.cati = 'pedavra'; R = .66; on = lambda a, r: math.radians(a % 360) * r; P3 = lambda f, u, w, v: f(np.array(float(u)), np.array(float(w)), np.array(float(v)))
    f = Q.yuvarlak((0, 0), R, Q.talus(.07, .30)); kap = Q.Delik(on(-90, R), .0, .46, .125, cerceve=.045, isik=None); Q.or_(Y, f, f.L, -.08, .56, 'moloz', delik=[kap], halka=True, sira=(.06, .10), en=(.09, .19)); Q.kapi(Y, f, kap, w=-.06, kanat=1); Q.sira_blok(Y, f, f.L, .56, .040, .022, .10, en=(.12, .2))
    V, F = _donel(np.array([R - .10, R - .10]), np.array([-.05, .58]), 40, (0, 0)); Y.ekle('moloz', V, F, V)
    Z0, Z1 = .60, 1.66; f = Q.yuvarlak((0, 0), .605, lambda v: -.165 * (np.asarray(v) - Z0) / (Z1 - Z0)); D = [Q.Delik(on(a, .605), z, z + .19, .058, kemer=False, cerceve=.026) for a, z in ((-90, .86), (-8, 1.02), (-172, 1.02))]; Q.sirt(Y, f, 0, f.L, Z0, Z1, 0, D, mat='siva')
    for d in D: Q.pencere(Y, f, d, derin=.07, parmak=False)
    m = 20          # ahşap kuşaklar ve dikmeler
    for v, w in ((Z0 + .035, .012), (1.14, .012), (Z1 - .03, .012)):
        for k in range(m):
            a, b = f.L * k / m, f.L * (k + 1.06) / m
            if not any(d.v0 - .04 < v < d.v1 + .04 and min(abs((a + b) / 2 - d.u), f.L - abs((a + b) / 2 - d.u)) < d.g + .06 for d in D): kiris(Y, P3(f, a, w, v), P3(f, b, w, v), .058, .040, ust=P3(f, a, 1, v) - P3(f, a, 0, v), tur=1)
    for a in range(-65, 295, 50):
        if min(abs((a - q + 180) % 360 - 180) for q in (-90, -8, -172)) > 14: kiris(Y, P3(f, on(a, .605), .012, Z0), P3(f, on(a, .605), .012, Z1), .056, .038, ust=P3(f, on(a, .605), 1, 1.) - P3(f, on(a, .605), 0, 1.), tur=1)
    Q.kulah(Y, (0, 0), Z1 + .005, .465, .66, .17)
    direk(Y, (0, -.30, 1.50), (0, -.74, 1.535), .062, .052, 0, 12); kiris(Y, (-.13, -.47, 1.455), (.13, -.47, 1.455), .06, .07, tur=1)          # kanat mili ve yatağı
    kiris(Y, (.02, .44, 1.78), (.10, 1.10, .10), .050, .050, tur=1); direk(Y, (.10, 1.08, -.05), (.10, 1.08, .24), .034, .030, 1, 9)          # külahı rüzgâra çeviren kol
    V, F = _donel(np.array([.030, .032, .165, .172, .165, .032, .030]), np.array([-.032, -.036, -.034, 0, .034, .036, .032]), 28, (0, 0)); e = eksen((.46, -.70, .165), (.8, -.6, 0), (.15, .20, .97), (.58, .77, -.25)); Y.ekle('tas2', e(V[:, 0], V[:, 1], V[:, 2]), F, V)          # duvara dayalı değirmen taşı
    [CV.cuval(Y, *a, **b) for a, b in (((-.40, -.76), {}), ((-.56, -.66), dict(r=.09, h=.16)), ((-.50, -.86), dict(yatik=14)))]; Q.fici(Y, .74, -.36, .075, .19); CV.saman(Y, -.80, -.22, .17, .15, .16, 900)
    for a in np.arange(11) * TAU / 11 + .2:
        if math.sin(a) > -.8: ot(Y, math.cos(a) * .80, math.sin(a) * .80, 18, .11, .05)


def degirmen_kanat(Y, faz=0.0, tepe=False):
    """Dört yelken kanat, mil çevresinde; faz 0..1 = çeyrek dönüş (dört kanat eş: döngü kesintisiz). tepe: göbeği eksene alınmış (komutan gözü döndürür)"""
    o = np.array([0, 0, 0.]) if tepe else np.array([0, -.70, 1.532]); g = np.random.default_rng(3); direk(Y, o + [0, .035, 0], o - [0, .085, 0], .085, .060, 0, 14)
    for k in range(4):
        a = (faz + k) * math.pi / 2; d, n, w = np.array([math.cos(a), 0, math.sin(a)]), np.array([-math.sin(a), 0, math.cos(a)]), np.array([0, -1., 0]); kiris(Y, o + d * .02, o + d * 1.16, .046, .040, ust=w, tur=1)
        q = lambda u, v, y=0.0: o + d * u + n * (v + .012) + w * (.010 + .20 * v + y)          # kanat düzlemi rüzgâra hafif eğik
        for u in np.linspace(.27, 1.13, 8): kiris(Y, q(u, -.05), q(u, .235), .017, .014, ust=w, tur=1)
        for v in (.115, .228): kiris(Y, q(.25, v), q(1.15, v), .017, .014, ust=w, tur=1)
        U, T = np.meshgrid(np.linspace(.29, 1.11, 19), np.linspace(.006, .222, 8), indexing='ij'); sis = .020 * np.sin((T - .006) / .216 * math.pi) * (1 + .5 * np.sin(U * 24)) + .012; P = np.stack([q(u, v, y) for u, v, y in zip(U.ravel(), T.ravel(), sis.ravel())]); i, j = np.meshgrid(np.arange(18), np.arange(7), indexing='ij')
        Q._bez(Y, P, np.stack([U.ravel(), T.ravel()], 1), np.tile((.80, .70, .52), (len(P), 1)) * (.90 + .14 * g.random((len(P), 1))), np.stack([i * 8 + j, (i + 1) * 8 + j, (i + 1) * 8 + j + 1, i * 8 + j + 1], -1).reshape(-1, 4))
        for u in (.40, .70, 1.0): boru(Y, 'halat', [q(u, .0, .02), q(u, .235, .02)], .0045, 5)


def kopru(Y, L=3.4, W=.66):
    """Taş ayaklı kemerli köprü: tabliye boyunca (x) kalaslar, iki yanda taş korkuluk; yükseklik eğrisi eskisiyle aynı"""
    kem = lambda t: .08 + .26 * np.cos(np.pi * np.asarray(t, float) / L); g = Y.r; n = 26
    for i in range(n): t = -L / 2 + (i + .5) * L / n; z = float(kem(t)); kiris(Y, (t, -W + .01, z + .010 * g.random()), (t, W - .01, z + .010 * g.random()), L / n - .008, .050, tur=int(g.integers(3)))
    for w in (-W * .55, 0, W * .55): boru(Y, 'ahsap1', np.stack([np.linspace(-L / 2, L / 2, 15), np.full(15, w), kem(np.linspace(-L / 2, L / 2, 15)) - .075], 1), .055, 9)
    for s in (-1, 1):          # yan duvar: kemer gözlü örme taş, üstünde kapak taşı
        f = eksen((-L / 2 - .22, s * (W + .10), 0), (1, 0, 0), (0, s, 0), (0, 0, 1)); T = L + .44; ust = lambda u: float(kem(np.clip(u - T / 2, -L / 2, L / 2)))
        C, H = [], []; u = 0.0
        while u < T - .05:
            e = min(.13 + .12 * g.random(), T - u); t = u + e / 2 - T / 2; yer = float(kem(np.clip(t, -L / 2, L / 2))); goz = .95 * math.sqrt(max(0.0, 1 - (t / (L * .33)) ** 2)) - .92; alt = max(-1.0, goz) if abs(t) < L * .33 else -1.0; v = yer + .20
            while v > alt + .03: h = min(.09 + .05 * g.random(), v - alt); C.append((u + e / 2, -.09, v - h / 2)); H.append((e / 2 - .004, .10, h / 2 - .004)); v -= h
            u += e
        blok(Y, 'tas', C, H, f, .011, (2, 1, 1), arka=True, puruz=.005); u = 0.0; C, H = [], []
        while u < T - .05: e = min(.22 + .12 * g.random(), T - u); C.append((u + e / 2, -.09, ust(u + e / 2) + .235)); H.append((e / 2 - .004, .125, .035)); u += e
        blok(Y, 'tas2', C, H, f, .012, (2, 1, 1), arka=True, puruz=.004)
        for t in (-L / 2 - .16, L / 2 + .16):          # baş ayakları ve mangal
            x, y = t, s * (W + .19); f2 = eksen((x, y, 0), (1, 0, 0), (0, 1, 0), (0, 0, 1)); blok(Y, 'tas2', [(0, 0, -.55 + .22 * k) for k in range(6)], [(.165 - .004 * k, .165 - .004 * k, .107) for k in range(6)], f2, .014, (2, 2, 1), arka=True, puruz=.006); blok(Y, 'tas2', [(0, 0, .70)], [(.20, .20, .040)], f2, .014, (2, 2, 1), arka=True, puruz=.004)
            V, F = Q._donel(np.array([.03, .06, .115, .13, .115, .09, .01]), np.array([.74, .76, .82, .90, .91, .87, .86]), 16, (x, y)); Y.ekle('demir', V, F, V); V, F = Q._donel(np.array([.10, .07, .02]), np.array([.885, .92, .94]), 12, (x, y)); Y.ekle('kor', V, F, V); Y.isik.append(((x, y, 1.05), .06))


# ---------------------------------------------------------------- kitaplık
TUR = {          # tür → (kopya sayısı, kurucu(Y, i, dolu))
    'cam': (6, lambda Y, i, d: cam(Y, 1.58, .50 - .03 * (i % 3), 1.0, (0, .05, .22)[i % 3])),
    'mese': (5, lambda Y, i, d: yaprakli(Y, 1.42, .50, lob=13 + i % 3, dolu=d)),
    'hus': (4, lambda Y, i, d: yaprakli(Y, 1.52, .42, 'kabuk_hus', 11, .80, .32, .06, .034, .90, .72, d)),
    'cali': (4, lambda Y, i, d: cali(Y, dolu=d)),
    'kaya': (7, lambda Y, i, d: kaya_kume(Y, i)),
    'falez': (5, lambda Y, i, d: falez(Y, i)),
    'dag': (6, lambda Y, i, d: dag(Y, i)),
    'cakil': (4, lambda Y, i, d: cakil(Y, i)),
    'egrelti': (3, lambda Y, i, d: egrelti(Y) if d > 0 else ot(Y, 0, 0, 14, .12, .06)),
    'saz': (4, lambda Y, i, d: saz(Y)),
    'kutuk': (4, lambda Y, i, d: kutuk(Y, i)),
    'kuru': (3, lambda Y, i, d: KU.kuru_agac(Y, 0, 0, 1.45, 11 + i * 7, 0, .060)),
}
DOLU = {'spring': 1.0, 'summer': 1.12, 'autumn': .86, 'frost': .30, 'winter': 0.0}
# taç renkleri (doğrusal): ağaç başına biri seçilir, ağırlıkla
RENK = {
    'spring': [((.130, .235, .045), 5), ((.175, .275, .050), 4), ((.095, .200, .050), 3), ((.62, .44, .46), 1.0), ((.66, .60, .52), .8)],
    'summer': [((.085, .165, .032), 5), ((.110, .190, .034), 4), ((.070, .140, .034), 3), ((.150, .195, .036), 2)],
    'autumn': [((.46, .20, .030), 4), ((.52, .30, .042), 4), ((.36, .085, .022), 3), ((.26, .20, .040), 2), ((.42, .13, .024), 3)],
    'frost': [((.24, .125, .042), 4), ((.19, .105, .044), 3), ((.27, .165, .060), 3)],
    'winter': [((.2, .2, .2), 1)],
}


def kitaplik(mevsim, ad='_doga'):
    """Türlerin kaynak koleksiyonu (sahneye bağlanmaz) → (koleksiyon, {tür: [sıra numaraları]})"""
    kol = bpy.data.collections.new(f'{ad}_{mevsim}'); no = {}; i = 0
    for t, (n, f) in TUR.items():
        for k in range(n):
            Y = Yapi(f'{t}{k}', 100 + k * 17 + len(t)); f(Y, k, DOLU[mevsim]); o = bpy.data.objects.new(f'{i:03d}_{t}{k}', tek_ag(Y, mevsim, f'dg_{t}{k}_{mevsim}')); kol.objects.link(o); no.setdefault(t, []).append(i); i += 1
    return kol, no


def sirala():
    """Modelleri kurmadan {tür: [sıra]} (komutan gözü yalnız yerleri ister)"""
    no, i = {}, 0
    for t, (n, _) in TUR.items(): no[t] = list(range(i, i + n)); i += n
    return no


def renk_sec(g, mevsim, n):
    R = RENK[mevsim]; p = np.array([w for _, w in R], float); q = g.choice(len(R), n, p=p / p.sum()); return np.array([c for c, _ in R])[q] * (.82 + .36 * g.random((n, 1))) * (1 + .10 * g.normal(size=(n, 3)))



def susle(koy, YER, A, g, mevsim):
    """Oyunu etkilemeyen doldurma: orman altı, kaya dibi, yol ve kıyı çakılı, dağın kendi kayalıkları"""
    zf = lambda x, y: float(A['zf'](np.array([x], np.float32), np.array([y], np.float32))[0]); gx, gy, n = A['gx'], A['gy'], len(A['gx']); alan = float((A['sd'] > .5).sum()) * (float(abs(gx[1] - gx[0])) * math.sqrt(2)) ** 2          # ızgara hücresi ~ karesi
    T = YER['cam'] + YER['yaprakli']; R = renk_sec(g, mevsim, max(1, len(T)))
    for (x, y, z, s), c in zip(T, R):
        for tur, p, bas, son, b0, b1 in (('cali', .40, .40, .9, .45, .95), ('egrelti', .85, .25, .9, .8, 1.5), ('egrelti', .6, .3, 1.1, .7, 1.3), ('kaya', .22, .4, 1.0, .35, .75), ('cakil', .30, .3, 1.0, .7, 1.2)):
            if g.random() < p: a = g.random() * TAU; q = bas + (son - bas) * g.random(); u, w = x + math.cos(a) * q, y + math.sin(a) * q; koy(tur, u, w, zf(u, w) - .015, b0 + (b1 - b0) * g.random(), c * (.9 if tur == 'cali' else 1.0) if tur in ('cali', 'egrelti') else None)
        if g.random() < .11: a = g.random() * TAU; u, w = x + math.cos(a) * 1.15, y + math.sin(a) * 1.15; koy('kutuk', u, w, zf(u, w), .9 + .5 * g.random())
    def sec(agir, adet):
        w = agir.astype(np.float64); t = w.sum()
        return g.choice(n, int(adet), p=w / t) if t > 0 and adet >= 1 else []
    # yalçın dağ: arazinin üstüne gömülü kaya kütleleri; zirveye doğru sıklaşır
    m = A['mtn']; hucre = alan / max(1, int((A['sd'] > .5).sum())); D = np.clip((m - .45) / .9, 0, 1)
    for i in sec(D, D.sum() * hucre * .85): q = min(1.0, m[i] / 2.6); s = (.50 + .55 * g.random()) * (.62 + .60 * q) * (.55 + .45 * min(1.0, (m[i] - .45) / .7)); h = min(s * (.62 + .55 * g.random()) * (.75 + .5 * q), .30 + .60 * m[i]); koy('dag',          # sınırda küçülür: yürünen yola taşmaz, arkadaki inşa yerini örtmez
            gx[i], gy[i], A['z'][i] - h * .16, (s, s * (.8 + .4 * g.random()), h))
    D = np.clip((m - .50) / .4, 0, 1) * np.clip(1.8 - m, 0, 1); [koy('kaya', gx[i], gy[i], A['z'][i] - .05, .6 + 1.0 * g.random() ** 1.5) for i in sec(D, D.sum() * hucre * .32)]
    # çayırın kendisi: öbek öbek alçak çalı, eğrelti, tek tük taş (hepsi diz altı; bina oturunca zemin yaması örter)
    ob = np.clip((KU.gurultu(gx * .5, gy * .5, 0 * gx, .55, 77, 3) + .02) / .25, 0, 1) * (A['sd'] > 1.2) * A['ok']
    for tur, sik, b0, b1 in (('egrelti', .115, .55, 1.15), ('cali', .040, .30, .62), ('cakil', .030, .5, 1.0), ('kaya', .016, .28, .62)):
        for i, c in (lambda I: zip(I, renk_sec(g, mevsim, max(1, len(I)))))(sec(ob, ob.sum() * hucre * sik)): koy(tur, gx[i], gy[i], A['z'][i] - .01, b0 + (b1 - b0) * g.random(), c if tur in ('cali', 'egrelti') else None)
    # göl ve ırmak kıyısı: sıralı taş, aralarında saz
    kiy = np.clip(A['gol'] * 1.6, 0, 1) * np.clip(1 - A['su'] * 1.5, 0, 1) * (A['sd'] > .8); dem = np.clip((KU.gurultu(gx, gy, 0 * gx, .8, 91, 2) + .10) / .2, 0, 1)
    for tur, w, sik, b0, b1 in (('saz', kiy * dem, 1.15, .7, 1.35), ('kaya', kiy * (1 - dem * .7), .42, .45, 1.25), ('cakil', kiy, .45, .7, 1.3)):
        for i in sec(w, w.sum() * hucre * sik): koy(tur, gx[i], gy[i], A['z'][i] - .03, b0 + (b1 - b0) * g.random())
    D = np.clip(A['shore'] - .35, 0, 1) * (A['z'] > -.80) + .55 * np.clip(A['road'] / .46, 0, 1) * (A['road'] < .43); [koy('cakil', gx[i], gy[i], A['z'][i] - .01, .7 + .7 * g.random()) for i in sec(D, D.sum() * hucre * .55)]
    D = (np.clip(A['shore'] - .30, 0, 1) * (A['sd'] > -.4) * (A['z'] > -.95)); [koy('kaya', gx[i], gy[i], A['z'][i] - .04, .45 + .75 * g.random() ** 2) for i in sec(D, D.sum() * hucre * .16)]


OZEL = {'rune': (2, rune_halkasi), 'damar': (3, maden_damari), 'goblin': (2, capulcu), 'kuyu': (1, kuyu), 'kopru': (1, lambda Y, i: kopru(Y)), 'degirmen': (1, degirmen)}


def ozel_yap(ad, i):
    """Bölge süsünün i. çeşidi: kuşbakışı da komutan gözü de bunu kurar"""
    n, f = OZEL[ad]; i %= n; Y = Yapi(f'ozel_{ad}_{i}', 100 + i * 13); f(Y, 7 + i * 5)
    if ad == 'kuyu':
        for b in Y.B.values(): b['V'] = [v * 1.75 for v in b['V']]
        if Y.D is not None: Y.D = [(m, V * 1.75, F, t) for m, V, F, t in Y.D]
    return Y


def ozel_yerler(L):
    """→ [(ad, çeşit, gx, gy, z, dönüş)]; dönüş: Blender'da z çevresinde derece (ön yüz ekranda sola-aşağı)"""
    say, out = {}, []
    for q in L: ad = q[0]; i = say[ad] = say.get(ad, -1) + 1; out.append((ad, i % OZEL[ad][0], q[1], q[2], 0.0 if ad == 'kopru' else q[3], math.degrees(math.atan2(q[4], q[5])) if ad == 'kopru' else 90.0))
    return out


def parcala(Y):
    """Süsü kuşbakışı için ayrı duran parçalarına böler: her taşın kendi derinliği olur, asker taşların arasından doğru görünür.
    → ([Yapi], [derinlik x + y]); ilki yere yatık ne varsa (döşeme, çakıl, kemik), derinliği yok. Dönüşü (Y.don) hesaba katılır"""
    a = math.radians(Y.don); c, s_ = math.cos(a), math.sin(a); K = []
    for mat, b in Y.B.items():
        n = 0
        for j, V in enumerate(b['V']): K.append((mat, j, n, *V[:, :2].min(0), *V[:, :2].max(0), V[:, 2].max(), V[V[:, 2] < V[:, 2].min() + .25][:, :2].mean(0))); n += len(V)
    yer = [k[7] < .10 and k[0] not in ('kor', 'runisik') for k in K]; up = list(range(len(K)))
    def bul(i):
        while up[i] != i: i = up[i]
        return i
    for i, p in enumerate(K):
        for j in range(i):
            q = K[j]
            if not yer[i] and not yer[j] and p[3] < q[5] + .04 and q[3] < p[5] + .04 and p[4] < q[6] + .04 and q[4] < p[6] + .04: up[bul(i)] = bul(j)
    G = {}
    for i in range(len(K)): G.setdefault(-1 if yer[i] else bul(i), []).append(i)
    out, der = [], []
    for g in sorted(G):
        Z = Yapi(f'{Y.ad}_p{len(out)}', 1); Z.kay, Z.don = Y.kay, Y.don; ag = np.array([len(Y.B[K[i][0]]['V'][K[i][1]]) for i in G[g]], float); m = sum(K[i][8] * w for i, w in zip(G[g], ag)) / ag.sum()
        for i in G[g]:
            mat, j, n0 = K[i][:3]; b = Y.B[mat]; h = Z.B.setdefault(mat, dict(V=[], F=[], Y=[], A=[], U=[], C=[], n=0)); h['V'].append(b['V'][j]); h['F'].append(b['F'][j] - n0 + h['n']); h['n'] += len(b['V'][j]); [h[q].append(b[q][j]) for q in 'YAUC']
        out.append(Z); der.append(None if g < 0 else float((m[0] * c - m[1] * s_) + (m[0] * s_ + m[1] * c)))
    if -1 not in G: out.insert(0, None); der.insert(0, None)
    return out, der


def ozel_kur(coll, L, mevsim, tohum, A):
    """Haritada (gx, gy) → Blender'da (gy, gx)"""
    for k, (ad, i, gx, gy, z, don) in enumerate(ozel_yerler(L)):
        Y = ozel_yap(ad, i); Y.ad += f'_{k}'; Y.kay, Y.don = np.array([gy, gx, z]), don
        for o in Y.bitir(coll):
            if not o.name.endswith(('_runisik', '_kor')): o.data.materials[0] = karla(o.data.materials[0], mevsim)
        if ad == 'goblin': _alev(coll, (gy, gx, z + .45), 60.0)
        if ad == 'rune': _alev(coll, (gy, gx, z + .85), 30.0, (.25, .60, 1.0))
        if ad == 'kopru':
            a = math.radians(don)
            for (x, y, h), _ in Y.isik: _alev(coll, (gy + x * math.cos(a) - y * math.sin(a), gx + x * math.sin(a) + y * math.cos(a), h), 7.0)


def ayna(Y):
    """Kuşbakışında kaya kopyaları aynalı eksende dizilir (MIRROR); aynı görünsün diye model burada bir kez aynalanır"""
    R = math.sqrt(.5); A = np.array([[-R, 0, R], [R, 0, R], [0, 1, 0]]) @ np.array([[1., 0, 0], [0, 0, 1], [0, 1, 0]])          # istemci ekseni (x, z, y) → Blender
    for b in Y.B.values(): b['V'] = [(v @ A.T).astype(np.float32) for v in b['V']]; b['F'] = [f[:, ::-1] for f in b['F']]
    if Y.D is not None: Y.D = [(m, (V @ A.T).astype(np.float32), F[:, ::-1], t) for m, V, F, t in Y.D]


def sade(ad, kol):
    """Komutan gözü için: 'dag_2', 'kaya_0', 'kutuk_1', 'rune_0'… (Q.SADE açıkken çağrılır)"""
    tur, i = ad.rsplit('_', 1); i = int(i)
    if tur in OZEL: Y = ozel_yap(tur, i)
    elif tur == 'kanat': Y = Yapi('dg_kanat_0', 3); degirmen_kanat(Y, 0.0, True)          # göbeği eksende: istemci döndürür (kayalar.js)
    else: Y = Yapi(f'dg_{ad}', 100 + i * 17 + len(tur)); TUR[tur][1](Y, i, 1.0); ayna(Y)
    Y.don = 0.0; Y.nesne = Y.bitir(kol); return Y


def _alev(coll, p, guc, renk=(1.0, .50, .17)): L = bpy.data.lights.new('dg_alev', 'POINT'); L.energy, L.color, L.shadow_soft_size = guc, renk, .10; o = bpy.data.objects.new('dg_alev', L); o.location = p; coll.objects.link(o)
