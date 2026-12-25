"""Haritanın doğası: ladin, meşe, huş, kuru ağaç, çalı, kaya. Ağacın yeri ve boyu haritanın kendi kurucusundan gelir (art/world/continent.py);
burada yalnız model vardır. Bir ağaç = tek ağ, birden çok malzeme; harita onu nokta başına kopyalar. Ölçü birimi: s = 1 ağacı (ladin 1,58 m, meşe 1,45 m)."""
import math
import bpy
import numpy as np
import malzeme as M
import orgu as Q
import kurt as KU
from orgu import Yapi, boru, direk, kaya, ot, _oz, _donel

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


KAR = {'spring': 0.0, 'summer': 0.0, 'autumn': 0.0, 'frost': .34, 'winter': .94}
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
    ince = 'kabuk_mese' if dolu > .5 or kabuk != 'kabuk_hus' else 'kabuk_husd'; r0 = .066 * dal_kal; boru(Y, kabuk, G, r0 * (1 - .52 * t) * (1 + .75 * np.exp(-t * 9)), 11)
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
def _kaya_ata(Y, L, tohum, adim, k, kat, pur, kes=-.10):
    b = max(float(np.abs(np.array(c)).max() + max(h) * 1.5) for c, h, _ in L); u = max(c[2] + max(h) * 1.4 for c, h, _ in L); f = KU.kayalar(L, k, tohum, kat, pur); V, F = KU.yuzey(f, (-b, -b, kes), (b, b, u), adim); Y.ekle('kayalik', V, F, V, .5, 0.0, 0.0)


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


# ---------------------------------------------------------------- kitaplık
TUR = {          # tür → (kopya sayısı, kurucu(Y, i, dolu))
    'cam': (6, lambda Y, i, d: cam(Y, 1.58, .50 - .03 * (i % 3), 1.0, (0, .05, .22)[i % 3])),
    'mese': (5, lambda Y, i, d: yaprakli(Y, 1.42, .50, lob=13 + i % 3, dolu=d)),
    'hus': (4, lambda Y, i, d: yaprakli(Y, 1.52, .42, 'kabuk_hus', 11, .80, .32, .06, .034, .90, .72, d)),
    'cali': (4, lambda Y, i, d: cali(Y, dolu=d)),
    'kaya': (7, lambda Y, i, d: kaya_kume(Y, i)),
    'falez': (5, lambda Y, i, d: falez(Y, i)),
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


def renk_sec(g, mevsim, n):
    R = RENK[mevsim]; p = np.array([w for _, w in R], float); q = g.choice(len(R), n, p=p / p.sum()); return np.array([c for c, _ in R])[q] * (.82 + .36 * g.random((n, 1))) * (1 + .10 * g.normal(size=(n, 3)))
