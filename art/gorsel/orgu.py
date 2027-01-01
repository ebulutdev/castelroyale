# Kule İttifakı — taş taş örülen yapı araçları: örgü duvar, köşe taşı, kemer, mazgal, konsol, kiremit, kiriş, bez.
#
#   Y = Yapi('kale', tohum=3); f = duz((x, y), (1, 0), L)            duvar yüzü: f(u, w, v) → dünya (u boyunca, w dışa, v yukarı; m)
#   or_(Y, f, L, 0, 2.4, delik=[Delik(u, v0, v1, g)])                taşlar + harç zemini; pencere(Y, f, d) çerçevesini kurar
#   Y.hasar.append(((x, y, z), R)) kurmadan önce yazılırsa o küredeki taşlar, kiremitler ve kalaslar düşer
#   Y.bitir(kol) → nesneler (malzeme başına bir ağ). Ölçüler oyun metresidir: asker 1,0 m; desenler gerçek boydadır (M.OLCEK = 1.75).
import bpy, math
import numpy as np
import malzeme as M
from alan import gurultu

O = M.OLCEK = 1.75


# ================================================================ malzemeler
def _oz(b):
    a = b.xyz(b.n('ShaderNodeAttribute', attribute_name='oz').outputs['Vector']); c = b.xyz(b.n('ShaderNodeAttribute', attribute_name='oz2').outputs['Vector'])
    return (*a, *c)                      # on, iki, leke, yükseklik, yanık, yaş (köklü bina: Yapi.yas)


def _tas(r, islak=0.0, yosun=.55, ad='KI_kale_tas'):
    """Kale taşı: taştan taşa ton farkı, kireç artığı, yağmur izi, dipte rutubet, yanık"""
    b = M.Dugum(ad); on, iki, leke, z, yan, yas = _oz(b)
    c, yz = M._tas_yuzu(b, r, b.carp(on, .85))
    c = b.renk(b.carp(b.ara(iki, .62, .98), .50), c, (r[0] * 1.15, r[1] * .92, r[2] * .68)); c = b.renk(b.carp(b.ara(iki, .02, .30, 1, 0), .45), c, tuple(x * .55 + .02 for x in r))
    ky = b.gurultu(b.yer(), .85, 8, .66); c = b.renk(b.carp(b.ara(ky, .50, .64), b.ara(b.gurultu(b.yer(), 14, 6, .7), .36, .56), .55), c, tuple(min(1, x * 1.75) for x in r))
    ak = b.gurultu(b.yer((7.5, 7.5, .42)), 1.0, 6, .62); c = b.renk(b.carp(leke, b.ara(ak, .36, .62), .88), c, (.070, .066, .056))
    dip = b.ara(b.topla(z, b.carp(b.cikar(b.gurultu(b.yer(), 1.6, 6, .65), .5), .9)), .02, .62, 1, 0); c = b.renk(b.carp(dip, .58), c, (.125, .115, .070))
    c = _yaslan(b, c, z, yas, .60, .40)
    c = b.renk(b.carp(yan, b.ara(b.gurultu(b.yer(), 3.2, 6, .66), .20, .52), .97), c, (.011, .010, .009))
    c, pr, _ = M._yosun(b, c, b.sayi(yz, .95, .78), yosun)
    M._bitir(b, c, 0.0, pr, b.kabart(yz, .0105, .95), {**M.VARSAYILAN, 'kir': .26, 'asinma': 0, 'islak': islak}, r, .95); return b.m


def _yaslan(b, c, z, yas, nem, yosun):
    """Yaşlı taş (yas 0..1): dipte koyu nem izi, kuytuda ve derzde yosun. yas 0 iken hiçbir şey değişmez"""
    g = b.gurultu(b.yer(), 1.9, 5, .62); c = b.renk(b.carp(yas, nem, b.ara(b.topla(z, b.carp(b.cikar(g, .5), 1.1)), .06, .62, 1, 0)), c, (.078, .076, .046))
    y = b.ara(b.topla(b.gurultu(b.yer(kay=(3, 7, 2)), 4.4, 7, .68), b.carp(b.ara(z, .1, 2.4, 1, 0), .10)), .50, .66); return b.renk(b.carp(yas, yosun, y), c, b.renk(b.gurultu(b.yer(), 60, 4, .7), (.050, .078, .016), (.125, .165, .042)))


def _harc(r=(.215, .19, .15), islak=0.0):
    b = M.Dugum('KI_harc'); on, iki, leke, z, yan, yas = _oz(b); g = b.gurultu(b.yer(), 44, 7, .72); i = b.gurultu(b.yer(), 5, 6, .6)
    c = b.renk(g, tuple(x * .42 for x in r), tuple(x * 1.15 for x in r)); c = b.renk(b.carp(i, .5), c, tuple(x * .45 for x in r)); c = _yaslan(b, c, z, yas, .55, .95); c = b.renk(b.carp(yan, .95), c, (.010, .009, .008))
    M._bitir(b, c, 0.0, .95, b.kabart(b.topla(g, b.carp(i, 1.2)), .016, .9), {**M.VARSAYILAN, 'kir': .5, 'asinma': 0, 'islak': islak}, r, 1.0); return b.m


CATI = {'mavi': (.045, .130, .430), 'kirmizi': (.430, .070, .040), 'yesil': (.070, .240, .060), 'sari': (.480, .290, .050)}


def _kiremit(r=(.088, .096, .112), islak=0.0, ad='KI_kiremit'):
    """Tek tek modellenmiş arduvaz ya da pişmiş kiremit: ton farkı, yaprak yaprak yüzey, liken"""
    b = M.Dugum(ad); on, iki, leke, z, yan, _ = _oz(b); kat = b.gurultu(b.yer((3, 3, 11)), 3.2, 8, .70, .5); in_ = b.gurultu(b.yer(), 42, 6, .7)
    c = b.renk(on, tuple(x * .50 for x in r), tuple(x * 1.75 for x in r)); c = b.renk(b.carp(b.ara(iki, .80, .98), .35), c, tuple(x * .45 + .04 for x in r)); c = b.renk(b.carp(b.ara(kat, .48, .72), .45), c, tuple(min(.8, x * 1.9 + .02) for x in r)); c = b.renk(b.carp(in_, .35), c, tuple(x * .4 for x in r))
    c = b.renk(b.carp(yan, .95), c, (.010, .009, .008)); c, pr, _ = M._yosun(b, c, b.sayi(kat, .44, .74), .30)
    M._bitir(b, c, 0.0, pr, b.kabart(b.topla(kat, b.carp(in_, .35)), .0085, .9), {**M.VARSAYILAN, 'kir': .18, 'asinma': 0, 'islak': islak}, r, .75); return b.m


def _ahsap(r, no, islak=0.0):
    """Meşe: kütüphanedeki ahşap + yanık + kalastan kalasa ton"""
    b = M.Dugum(f'KI_kale_ahsap{no}'); on, iki, leke, z, yan, _ = _oz(b)
    lif = b.gurultu(b.yer((230, 230, 5)), 1.0, 5, .65); iri = b.gurultu(b.yer((52, 52, 1.7)), 1.0, 5, .6); hal = b.gurultu(b.yer((70, 42, 1.1), don=(0, 0, .3)), 1.0, 3, .55, .35); cat = b.carp(b.ara(iri, .62, .67), b.ara(lif, .30, .55))
    c = b.renk(b.ara(b.topla(b.carp(hal, .75), b.carp(lif, .45)), .36, .84), tuple(q * .45 for q in r), tuple(q * 1.45 for q in r)); c = b.acik(c, b.sayi(on, .62, 1.32)); c = b.renk(b.carp(b.ara(iki, .35, 1.0), .55), c, (.225, .205, .178))
    c = b.renk(b.carp(b.ara(b.gurultu(b.yer((6, 6, .5)), 1.0, 5, .6), .45, .72), .6), c, tuple(q * .30 for q in r)); c = b.renk(cat, c, (.010, .007, .005)); c = b.renk(b.carp(yan, .97), c, (.0085, .0078, .0072))
    M._bitir(b, c, 0.0, b.sayi(lif, .66, .90), b.kabart(b.topla(b.topla(b.carp(lif, .42), b.carp(hal, .35)), b.carp(cat, -1.6)), .0042, .95), {**M.VARSAYILAN, 'kir': .30, 'asinma': 0, 'islak': islak}, r, 1.0); return b.m


def _ot():
    b = M.Dugum('KI_ot'); on, iki, leke, z, yan, _ = _oz(b); c = b.renk(on, (.060, .150, .012), (.190, .340, .040)); c = b.renk(b.carp(b.ara(iki, .70, 1.0), .6), c, (.38, .36, .11)); c = b.acik(c, b.sayi(leke, .45, 1.25)); b.bsdf('Base Color', c); b.bsdf('Roughness', .72); b.bsdf('Specular IOR Level', .25)
    t = b.n('ShaderNodeBsdfTranslucent'); b.koy(t.inputs[0], c); q = b.n('ShaderNodeMixShader'); q.inputs[0].default_value = .30; b.nt.links.new(b.bs.outputs[0], q.inputs[1]); b.nt.links.new(t.outputs[0], q.inputs[2]); b.nt.links.new(q.outputs[0], b.cik.inputs['Surface']); return b.m


def _toprak(islak=0.0):
    """Binanın çevresinde ezilmiş toprak: kenarda gürültüyle eriyen saydamlık (leke = örtücülük)"""
    b = M.Dugum('KI_toprak'); on, iki, leke, z, yan, _ = _oz(b); a, i, t = b.gurultu(b.yer(), 2.6, 8, .64, .3), b.gurultu(b.yer(), 26, 7, .7), b.hucre(b.yer(), 17); tas = b.carp(b.ara(t, .20, .28, 1, 0), b.ara(b.hucre(b.yer(), 17, 'F1', 'Color'), .52, .60))
    c = b.renk(b.ara(a, .3, .7), (.120, .078, .036), (.290, .200, .102)); c = b.renk(b.carp(i, .45), c, (.090, .066, .028)); c = b.renk(b.carp(b.ara(b.gurultu(b.yer(), 6.5, 7, .7, .4), .50, .70), .55), c, (.105, .125, .028)); c = b.renk(tas, c, b.renk(i, (.30, .27, .22), (.55, .50, .41)))
    al = b.carp(b.ara(b.topla(b.topla(leke, b.carp(b.cikar(b.gurultu(b.yer(), 2.1, 6, .60), .5), .75)), b.carp(b.cikar(b.gurultu(b.yer((34, 34, 34)), 1.0, 4, .7), .5), .85)), .22, .95), .90); b.bsdf('Alpha', al)
    M._bitir(b, c, 0.0, .95, b.kabart(b.topla(b.topla(a, b.carp(i, .4)), b.carp(tas, .35)), .030, .9), {**M.VARSAYILAN, 'kir': 0, 'asinma': 0, 'islak': 0}, c and (.1, .1, .1), 1.0); return b.m


def _yaprak():
    b = M.Dugum('KI_yaprak'); on, iki, leke, z, yan, _ = _oz(b); c = b.renk(on, (.030, .095, .016), (.120, .250, .045)); c = b.acik(c, b.sayi(leke, .40, 1.35)); b.bsdf('Base Color', c); b.bsdf('Roughness', .55); b.bsdf('Specular IOR Level', .35); return b.m


def _saman():
    b = M.Dugum('KI_saman'); on, iki, leke, z, yan, _ = _oz(b); lif = b.gurultu(b.yer((9, 70, 70)), 1.0, 5, .7); c = b.renk(on, (.42, .27, .085), (.86, .64, .28)); c = b.renk(b.carp(b.ara(lif, .35, .62, 1, 0), .6), c, (.24, .145, .045)); c = b.acik(c, b.sayi(leke, .62, 1.15)); b.bsdf('Base Color', c); b.bsdf('Roughness', .8); return b.m


def _kor():
    b = M.Dugum('KI_kor'); b.nt.nodes.remove(b.bs); n = b.gurultu(b.yer(), 26, 5, .7); e = b.n('ShaderNodeEmission'); b.koy(e.inputs[0], b.renk(n, (1, .10, .012), (1, .55, .12))); b.koy(e.inputs[1], b.ara(n, .35, .7, .2, 5)); b.nt.links.new(e.outputs[0], b.cik.inputs['Surface']); return b.m


def _yaldiz():
    """Altın varak: pirinçten açık ve mat, kuşbakışında küçükken de altın okunur"""
    b = M.Dugum('KI_yaldiz'); i = b.gurultu(b.yer(), 9, 5, .6); c = b.renk(i, (.44, .25, .055), (.80, .52, .15)); b.bsdf('Base Color', c); b.bsdf('Metallic', .45); b.bsdf('Roughness', .42); return b.m


def _cam(guc=6.0):
    """İçeride yanan ateşle aydınlanan pencere: kemik kâğıt cam, alta doğru sıcak"""
    b = M.Dugum('KI_pencere'); b.nt.nodes.remove(b.bs); on, iki, *_ = _oz(b); n = b.gurultu(b.yer(), 5, 4, .6); e = b.n('ShaderNodeEmission')
    b.koy(e.inputs[0], b.renk(b.ara(b.topla(n, b.carp(on, .4)), .3, 1.0), (1, .30, .050), (1, .53, .16))); g = b.n('ShaderNodeValue'); g.name = 'guc'; g.outputs[0].default_value = guc
    b.koy(e.inputs[1], b.carp(g.outputs[0], b.sayi(on, .45, 1.15), b.ara(n, .1, .7, .55, 1.2))); b.nt.links.new(e.outputs[0], b.cik.inputs['Surface']); return b.m


ISLAK = 0.0
TAS, TAS2, MOLOZ, HARC = (.560, .500, .405), (.680, .620, .515), (.470, .415, .335), (.40, .35, .27)
AHSAP = [(.430, .262, .130), (.300, .168, .080), (.510, .345, .195)]
MAL = {
    'tas': lambda: _tas(TAS, ISLAK), 'tas2': lambda: _tas(TAS2, ISLAK, .45, 'KI_kale_tas2'), 'moloz': lambda: _tas(MOLOZ, ISLAK, .55, 'KI_kale_moloz'), 'harc': lambda: _harc(HARC, ISLAK),
    **{f'cati_{t}': (lambda t=t: _kiremit(CATI[t], ISLAK, f'KI_cati_{t}')) for t in CATI}, 'kiremit': lambda: _kiremit(islak=ISLAK), 'pedavra': lambda: _kiremit((.165, .138, .105), ISLAK, 'KI_pedavra'), 'ot': _ot, 'yaprak': _yaprak, 'saman': _saman, 'kor': _kor, 'toprak': lambda: _toprak(ISLAK), 'demir': lambda: M.malzeme('demir', kir=.3, asinma=.0, islak=ISLAK), 'kursun': lambda: M.malzeme('celik_dovme', (.13, .135, .145), kir=.35, asinma=0),
    'cam': _cam, 'bez': lambda: M.malzeme('yun', renk_ozn='boya', kir=.35, asinma=.15, islak=ISLAK * .6), 'altin': lambda: M.malzeme('pirinc', kir=.3, asinma=0), 'yaldiz': _yaldiz, 'halat': lambda: M.malzeme('yun', (.33, .245, .14), kir=.4, asinma=0),
    **{f'ahsap{i}': (lambda i=i: _ahsap(AHSAP[i], i, ISLAK)) for i in range(3)},
}
_kurulu = {}


def mal(ad):
    m = _kurulu.get(ad)
    try:
        if m is not None and m.name: return m
    except ReferenceError: pass
    _kurulu[ad] = m = MAL[ad](); return m


def pencere_isigi(guc): mal('cam').node_tree.nodes['guc'].outputs[0].default_value = guc


# ================================================================ toplayıcı
SADE = False          # fp_yapi.py açar


class Yapi:
    def __init__(s, ad, tohum=1, takim=(.020, .055, .175)):
        s.ad, s.r, s.B, s.hasar, s.yanik, s.takim, s.isik, s.say = ad, np.random.default_rng(tohum), {}, [], [], np.array(takim), [], 0
        s.yas = 0.0; s.cati = 'kiremit'; s.kay = np.zeros(3); s.don = 0.0                     # yapının dünyadaki yeri ve dönüşü (derece)
        s.D = [] if SADE else None                                                # komutan gözünün sade gövdesi: [(malzeme, V, F üçgen, tür)]

    def dus(s, mat, V, F, tur='kutu'):
        """Sade gövdeye üçgen ekler. tur: 'kutu' (her adacık bir parça), 'deri' (yüzey), sayı (o kadar üçgene sadeleşecek ham ağ)"""
        F = np.asarray(F, np.int64)
        if s.D is None or not len(F): return
        if F.shape[1] == 4: F = np.concatenate([F[:, :3], F[:, [0, 2, 3]]]); F = F[(F[:, 0] != F[:, 1]) & (F[:, 1] != F[:, 2]) & (F[:, 0] != F[:, 2])]
        s.D.append((mat, np.array(V, np.float32), F, tur))

    def ekle(s, mat, V, F, yer, on=.5, iki=.5, leke=0.0, uv=None, boya=None, dus=True):
        if dus is not False and s.D is not None: q = np.asarray(V); s.dus(mat, q, F, 30 + int(900 * float(np.linalg.norm(np.ptp(q, 0))) ** 1.4) if dus is True else dus)
        n = len(V); b = s.B.setdefault(mat, dict(V=[], F=[], Y=[], A=[], U=[], C=[], n=0)); f = lambda x: np.broadcast_to(np.asarray(x, np.float32), (n,))
        b['V'].append(np.asarray(V, np.float32)); b['F'].append(np.asarray(F, np.int64) + b['n']); b['n'] += n; b['Y'].append(np.asarray(yer, np.float32) * O)
        b['A'].append(np.stack([f(on), f(iki), f(leke)], 1)); b['U'].append(np.asarray(uv if uv is not None else np.asarray(yer)[:, [0, 2]], np.float32) * O); b['C'].append(np.broadcast_to(np.asarray(boya if boya is not None else (.5, .5, .5), np.float32), (n, 3)))

    def dusen(s, P):
        """P (n×3): hasar küresinde kalanlar → True"""
        d = np.zeros(len(P), bool)
        for c, R in s.hasar: d |= np.linalg.norm(P - np.array(c), axis=1) < R * (.86 + .28 * s.r.random(len(P)))
        return d

    def bitir(s, kol):
        a = math.radians(s.don); D = np.array([[math.cos(a), -math.sin(a), 0], [math.sin(a), math.cos(a), 0], [0, 0, 1]], np.float32); L = []
        for ad, b in s.B.items():
            V = np.concatenate(b['V']); F = np.concatenate(b['F']); me = bpy.data.meshes.new(f'{s.ad}_{ad}'); m = len(F)
            y = np.zeros(len(V), np.float32)
            for c, R, g in s.yanik: q = V - np.array(c, np.float32); q[:, 2] = np.where(q[:, 2] > 0, q[:, 2] * .42, q[:, 2] * 1.5); y = np.maximum(y, g * np.clip(1.25 - np.linalg.norm(q, axis=1) / R, 0, 1))
            W = V @ D.T + s.kay
            me.vertices.add(len(V)); me.vertices.foreach_set('co', W.astype(np.float32).ravel()); me.loops.add(m * 4); me.loops.foreach_set('vertex_index', F.astype(np.int32).ravel())
            me.polygons.add(m); me.polygons.foreach_set('loop_start', np.arange(0, m * 4, 4, dtype=np.int32)); me.polygons.foreach_set('use_smooth', np.ones(m, bool)); me.update(calc_edges=True)
            A = me.attributes; A.new('yer', 'FLOAT_VECTOR', 'POINT').data.foreach_set('vector', np.concatenate(b['Y']).ravel()); A.new('oz', 'FLOAT_VECTOR', 'POINT').data.foreach_set('vector', np.concatenate(b['A']).ravel())
            A.new('oz2', 'FLOAT_VECTOR', 'POINT').data.foreach_set('vector', np.stack([V[:, 2], y, y * 0 + s.yas], 1).astype(np.float32).ravel())
            if ad == 'bez': C = np.concatenate(b['C']); A.new('boya', 'FLOAT_COLOR', 'POINT').data.foreach_set('color', np.c_[C, np.ones(len(C))].astype(np.float32).ravel())
            U = np.concatenate(b['U']); me.uv_layers.new(name='metre').data.foreach_set('uv', U[F.ravel()].astype(np.float32).ravel()); me.materials.append(mal(ad))
            o = bpy.data.objects.new(f'{s.ad}_{ad}', me); kol.objects.link(o); o['iki_yuz'] = 1; L.append(o); s.say += m
        if s.D is not None: s.D = [(q, V @ D.T + s.kay, F, t) for q, V, F, t in s.D]
        return L


# ================================================================ yüz haritaları: (u, w, v) → dünya
def talus(e, h): return lambda v: e * np.clip(1 - np.asarray(v) / h, 0, 1)          # dibe doğru e kadar genişleyen etek


def duz(o, ex, L, sev=None, dis=0.0):
    """o: (x, y) başlangıç, ex: yatay yön; dışa bakan yön ex'in sağıdır. L: boy (etekte köşeler birbirine yetişsin)"""
    ex = np.array([*ex, 0], float); ex /= np.linalg.norm(ex); n = np.array([ex[1], -ex[0], 0]); o = np.array([o[0], o[1], 0], float)
    def f(u, w, v):
        k = (sev(v) if sev else 0) + dis; u = L / 2 + (u - L / 2) * (1 + 2 * k / L); return o + ex * u[..., None] + n * (w + k)[..., None] + np.array([0, 0, 1.]) * np.asarray(v)[..., None]
    f.L = L; return f


def yuvarlak(c, R, sev=None, a0=0.0, dis=0.0):
    """Yuvarlak burç yüzü. u: R yarıçapındaki yay boyu"""
    def f(u, w, v):
        a = a0 + u / R; q = R + w + (sev(v) if sev else 0) + dis; return np.stack([c[0] + q * np.cos(a), c[1] + q * np.sin(a), np.asarray(v) + 0 * q], -1)
    f.L = 2 * math.pi * R; f.R = R; return f


def dunya(u, w, v): return np.stack([u, w, v], -1)


def eksen(o, X, Y, Z):
    o, X, Y, Z = (np.array(q, float) for q in (o, X, Y, Z)); return lambda u, w, v: o + X * u[..., None] + Y * w[..., None] + Z * v[..., None]


# ================================================================ blok: yuvarlatılmış, pürüzlü kutu (toplu)
def _dugum(n, tek=False):
    ic = np.linspace(-1, 1, n + 2)[1:-1]; a = np.r_[[-1] * (1 if tek else 3), ic, 1, 1, 1]; b = np.r_[[0] if tek else [0, .38, 1], -ic, -1, -.38, 0]; return a, b


_kalip = {}


def kalip(nu, nw, nv, arka):
    k = (nu, nw, nv, arka)
    if k in _kalip: return _kalip[k]
    E = [_dugum(nu), _dugum(nw, not arka), _dugum(nv)]; N = [len(e[0]) for e in E]; no = -np.ones(N, int); G = np.stack(np.meshgrid(*[np.arange(n) for n in N], indexing='ij'), -1).reshape(-1, 3)
    yuz = np.any((G == 0) | (G == np.array(N) - 1), 1)
    if not arka: yuz &= ~((G[:, 1] == 0) & (G[:, 0] > 0) & (G[:, 0] < N[0] - 1) & (G[:, 2] > 0) & (G[:, 2] < N[2] - 1))
    G = G[yuz]; no[tuple(G.T)] = np.arange(len(G)); F = []
    for e in range(3):
        a, b = [(1, 2), (2, 0), (0, 1)][e]
        for yon in (0, 1):
            if e == 1 and yon == 0 and not arka: continue
            I, J = np.meshgrid(np.arange(N[a] - 1), np.arange(N[b] - 1), indexing='ij'); I, J = I.ravel(), J.ravel(); q = []
            for di, dj in ((0, 0), (1, 0), (1, 1), (0, 1)): p = np.zeros((len(I), 3), int); p[:, e] = yon * (N[e] - 1); p[:, a] = I + di; p[:, b] = J + dj; q.append(no[tuple(p.T)])
            q = np.stack(q, 1); F.append(q if yon else q[:, ::-1])
    A = np.stack([E[i][0][G[:, i]] for i in range(3)], 1); B = np.stack([E[i][1][G[:, i]] for i in range(3)], 1); _kalip[k] = (A, B, np.concatenate(F)); return _kalip[k]


def _sade_kalip(n, arka, pah=False):
    """Düz kutu yüzeyi: eksen başına n dilim; pah: kenarları kırık (kaya)"""
    k = ('s', *n, arka, pah)
    if k in _kalip: return _kalip[k]
    E = [np.array([-1, -1, 1, 1.]) if pah else np.linspace(-1, 1, q + 1) for q in n]; B = [np.array([0, 1, -1, 0.]) if pah else 0 * e for e in E]; N = [len(e) for e in E]; no = -np.ones(N, int); G = np.stack(np.meshgrid(*[np.arange(q) for q in N], indexing='ij'), -1).reshape(-1, 3)
    G = G[np.any((G == 0) | (G == np.array(N) - 1), 1)]; no[tuple(G.T)] = np.arange(len(G)); F = []
    for e in range(3):
        a, b = [(1, 2), (2, 0), (0, 1)][e]
        for yon in (0, 1):
            if e == 1 and yon == 0 and not arka: continue
            I, J = np.meshgrid(np.arange(N[a] - 1), np.arange(N[b] - 1), indexing='ij'); I, J = I.ravel(), J.ravel(); q = []
            for di, dj in ((0, 0), (1, 0), (1, 1), (0, 1)): p = np.zeros((len(I), 3), int); p[:, e] = yon * (N[e] - 1); p[:, a] = I + di; p[:, b] = J + dj; q.append(no[tuple(p.T)])
            q = np.stack(q, 1); F.append(q if yon else q[:, ::-1])
    _kalip[k] = tuple(np.stack([Q_[i][G[:, i]] for i in range(3)], 1) for Q_ in (E, B)) + (np.concatenate(F),); return _kalip[k]


def dilim(g, a, b, tol=.0035, en=20):
    """g(t) eğrisi (t: a..b, çok noktalı) kaç düz parçayla tol içinde kalır"""
    for n in (1, 2, 3, 4, 6, 8, 10, 12, 16, 20, 24, 28):
        t = np.linspace(a, b, n + 1); m = (t[1:] + t[:-1]) / 2; P = g(t); hata = np.linalg.norm(g(m) - (P[..., 1:, :] + P[..., :-1, :]) / 2, axis=-1).max()
        if hata < tol or n >= en: return n


def deri(Y, f, u0, u1, v0, v1, w, delik=(), ust=None, mat='tas', yon=1, tol=.005, tur='deri'):
    """Sade gövdenin yüzeyi: tek tek taş ya da kiremit yerine bütün duvar/çatı. Açıklıklar kesilir, eğri yüz gerektiği kadar bölünür"""
    if Y.D is None: return
    from mathutils import Vector
    from mathutils.geometry import delaunay_2d_cdt
    K = lambda u, v: f(np.asarray(u, float), 0 * np.asarray(u, float) + w, np.asarray(v, float)); S = np.linspace(0, 1, 5)
    nu = dilim(lambda t: np.stack([K(t, 0 * t + v0 + (v1 - v0) * q) for q in (.02, .5, .98)]), u0, u1, tol); nv = dilim(lambda t: np.stack([K(0 * t + u0 + (u1 - u0) * q, t) for q in (0, .37, .75)]), v0, v1, tol)
    sinir = (lambda v: ust(v)) if ust else (lambda v: (u0, u1)); P, E = [], []
    def yol(L, kapali=False):
        n = len(P); P.extend((float(np.clip(x, u0 - 9, u1 + 9)), float(np.clip(y, v0, v1))) for x, y in L); E.extend((n + i, n + i + 1) for i in range(len(L) - 1))
        if kapali: E.append((n + len(L) - 1, n))
    vs = np.linspace(v0, v1, 9 if ust else 2); ab = [sinir(v) for v in vs]; yol([(a, v) for (a, _), v in zip(ab, vs)] + [(b, v) for (_, b), v in zip(ab[::-1], vs[::-1])], True)
    for u in np.linspace(u0, u1, nu + 1)[1:-1]: yol([(u, v0), (u, v1)])
    for v in np.linspace(v0, v1, nv + 1)[1:-1]: a, b = sinir(v); yol([(a, v), (b, v)])
    ek = .020
    for d in delik:
        if d.v1 + ek <= v0 or d.v0 - ek >= v1: continue
        g = d.g + ek; t = d.v1 + ek - g if d.kemer else d.v1 + ek; yol([(d.u - g, d.v0 - ek), (d.u - g, t)] + ([(d.u - g * math.cos(a), t + g * math.sin(a)) for a in np.linspace(0, math.pi, 7)[1:-1]] if d.kemer else []) + [(d.u + g, t), (d.u + g, d.v0 - ek)], True)
    V, _, F, *_ = delaunay_2d_cdt([Vector(p) for p in P], E, [], 0, 1e-5); V = np.array([v[:] for v in V]); F = np.array([q for q in F if len(q) == 3], int)
    if not len(F): return
    m = V[F].mean(1); a, b = np.array([sinir(v) for v in m[:, 1]], float).T; kal = (m[:, 0] > a) & (m[:, 0] < b)
    for d in delik: kal &= ~(np.abs(m[:, 0] - d.u) < d.yari(m[:, 1], ek))
    F = F[kal]; W = f(V[:, 0], 0 * V[:, 0] + w, V[:, 1]); e = 1e-3; c = V[F].mean(1); d = f(c[:, 0], 0 * c[:, 0] + w + e * yon, c[:, 1]) - f(c[:, 0], 0 * c[:, 0] + w, c[:, 1]); n = np.cross(W[F[:, 1]] - W[F[:, 0]], W[F[:, 2]] - W[F[:, 0]]); t = (n * d).sum(1) < 0; F[t] = F[t][:, ::-1]
    Y.dus(mat, W, F[np.linalg.norm(n, axis=1) > 1e-9], tur)


def dudak(Y, f, u0, u1, v, w0, w1, mat, tol=.005):
    """Çatı örtüsünün saçaktaki kalınlığı"""
    if Y.D is None: return
    n = dilim(lambda t: f(t, 0 * t + w0, 0 * t + v)[None], u0, u1, tol); u = np.linspace(u0, u1, n + 1); V = np.vstack([f(u, 0 * u + w0, 0 * u + v), f(u, 0 * u + w1, 0 * u + v)]); i = np.arange(n); F = np.stack([i, i + 1, i + n + 2, i + n + 1], 1); d = f(u[:1], 0 * u[:1] + w0, 0 * u[:1] + v - .001) - V[:1]
    if (np.cross(V[1] - V[0], V[n + 1] - V[0]) * d[0]).sum() < 0: F = F[:, ::-1]
    Y.dus(mat, V, F, 'deri')


def blok(Y, mat, c, h, f, r=.010, bol=(2, 1, 1), arka=False, puruz=.0045, frek=11.0, oyna=.6, egim=0.0, on=None, iki=None, leke=None, dik=False, bic=None, dus=True):
    """c, h (n×3): merkez ve yarı boy (u, w, v). oyna: küçük rasgele dönme (derece). leke(u, v): yağmur izi. dik: damar u yönünde. bic(P, c, h) → P: biçim bozma"""
    c, h = np.atleast_2d(np.asarray(c, float)), np.atleast_2d(np.asarray(h, float)); n = len(c)
    if not n: return
    g = Y.r; w0 = f(c[:, 0], c[:, 1], c[:, 2]); kal = ~Y.dusen(w0) if Y.hasar else np.ones(n, bool); on = g.random(n) if on is None else np.broadcast_to(np.asarray(on, float), (n,)); iki = g.random(n) if iki is None else np.broadcast_to(np.asarray(iki, float), (n,))
    c, h, on, iki = c[kal], h[kal], on[kal], iki[kal]; n = len(c)
    if not n: return
    A, B, F = kalip(*bol, arka); K = len(A); rr = np.minimum(r, .46 * h.min(1))[:, None, None]; H = h[:, None, :]
    P = A[None] * H + B[None] * rr; C = np.clip(P, -(H - rr), H - rr); d = P - C; l = np.linalg.norm(d, axis=2, keepdims=True) + 1e-9; N = d / l; P = C + N * rr
    if egim: P[..., 1] -= egim * P[..., 2] / H[..., 2]
    if bic: P = bic(P, c[:, None, :], H)
    t = np.radians(g.normal(0, oyna, (n, 3)))[:, None] if oyna else None
    if Y.D is not None and dus: _sade_kutu(Y, mat, c, h, f, rr, arka, egim, bic, t)
    if oyna:
        P = P + np.stack([-t[..., 2] * P[..., 2] + t[..., 1] * P[..., 1], -t[..., 0] * P[..., 2] - t[..., 1] * P[..., 0], t[..., 2] * P[..., 0] + t[..., 0] * P[..., 1]], -1)
    q = (P + c[:, None]).reshape(-1, 3); k = np.repeat(g.random((n, 3)) * 40, K, 0)
    if puruz:
        s = q + k; kose = 1 + .9 * (np.abs(d) > rr * .3).sum(2).reshape(-1, 1).clip(1, 3) - .9; e = gurultu(s[:, 0], s[:, 1], s[:, 2], frek, 3, 3) + .45 * gurultu(s[:, 0], s[:, 1], s[:, 2], frek * 3.7, 5, 2); q = q + N.reshape(-1, 3) * (e[:, None] * puruz * kose)
    e = 1e-3; p0 = np.array([[c[0][0], c[0][1], c[0][2]]] * 4) + np.array([[0, 0, 0], [e, 0, 0], [0, e, 0], [0, 0, e]]); J = f(p0[:, 0], p0[:, 1], p0[:, 2]); ters = np.linalg.det(J[1:] - J[0]) < 0
    W = f(q[:, 0], q[:, 1], q[:, 2]); F = (F[:, ::-1] if ters else F)[None] + (np.arange(n) * K)[:, None, None]; yer = q + k * np.array([1, 1, 0 if leke is not None else 1]) * (.0 if leke is not None else 1)
    if dik: yer = yer[:, [1, 2, 0]]
    Y.ekle(mat, W, F.reshape(-1, 4), yer, np.repeat(on, K), np.repeat(iki, K), leke(q[:, 0], q[:, 2]) if leke is not None else 0.0, uv=q[:, [0, 2]], dus=False)


def sade(Y, mat, c, h, f, bic=None, en=12, tol=.0045):
    """Yalnız sade gövdeye düz kutu: tek tek taşların yerine bütün kuşak, diş, kemer"""
    if Y.D is not None and not Y.hasar: c, h = (np.atleast_2d(np.asarray(q, float)) for q in (c, h)); _sade_kutu(Y, mat, c, h, f, np.zeros((len(c), 1, 1)), True, 0.0, bic, None, en, tol)


def _sade_kutu(Y, mat, c, h, f, rr, arka, egim, bic, t, en=12, tol=.0045):
    """Blokların sade gövdesi: eğri yüzde bölünmüş düz kutu; perçin gibi ufaklar yalnız dokuya pişer"""
    m = (h.max(1) > .013) & (np.sort(h, 1)[:, 1] > .0032)
    if not m.any(): return
    c, h, rr = c[m], h[m], rr[m]; t = t[m] if t is not None else None; n = len(c); pah = arka and mat == 'moloz' and float((rr[:, 0, 0] / h.min(1)).min()) > .24 and float(h.max()) > .045 and float((h.min(1) / h.max(1)).max()) > .42        # yalnız küpe yakın taş
    def uret(A, B, c, h, rr, t):
        H = h[:, None, :]; P = np.broadcast_to(A[None] * H, (len(c), len(A), 3)).copy()
        if pah: P = P + B[None] * rr; C = np.clip(P, -(H - rr), H - rr); d = P - C; P = C + d / (np.linalg.norm(d, axis=2, keepdims=True) + 1e-9) * rr
        if egim: P[..., 1] -= egim * P[..., 2] / H[..., 2]
        if bic: P = bic(P, c[:, None, :], H)
        if t is not None: P = P + np.stack([-t[..., 2] * P[..., 2] + t[..., 1] * P[..., 1], -t[..., 0] * P[..., 2] - t[..., 1] * P[..., 0], t[..., 2] * P[..., 0] + t[..., 0] * P[..., 1]], -1)
        q = (P + c[:, None]).reshape(-1, 3); return f(q[:, 0], q[:, 1], q[:, 2]).reshape(len(c), len(A), 3)
    i = int(h.max(1).argmax()); N = [1, 1, 1]
    if not pah:
        for e in range(3):
            def g(x):
                L = []
                for a in (-1, 1):
                    for b in (-1, 1): A = np.empty((len(x), 3)); A[:, e] = x; A[:, (e + 1) % 3] = a; A[:, (e + 2) % 3] = b; L.append(uret(A, 0 * A, c[i:i + 1], h[i:i + 1], rr[i:i + 1], None)[0])
                return np.stack(L)
            N[e] = dilim(g, -1, 1, tol, en)
    A, B, F = _sade_kalip(N, arka, pah); W = uret(A, B, c, h, rr, t); K = len(A); p = W[i][F]; n_ = np.cross(p[:, 1] - p[:, 0], p[:, 2] - p[:, 0]); ters = float((n_ * (p.mean(1) - W[i].mean(0))).sum()) < 0
    Y.dus(mat, W.reshape(-1, 3), ((F[:, ::-1] if ters else F)[None] + (np.arange(n) * K)[:, None, None]).reshape(-1, 4), 'kutu')


# ================================================================ duvar
class Delik:
    """Duvardaki açıklık: u merkez, v0 alt, v1 üst (kemerde tepe), g yarı en"""
    def __init__(s, u, v0, v1, g, kemer=True, cerceve=.045, isik=True, sivri=0.0): s.u, s.v0, s.v1, s.g, s.kemer, s.c, s.isik, s.sivri = u, v0, v1, g, kemer, cerceve, isik, sivri

    def yari(s, v, ek=0.0):
        """v yüksekliğinde yarı en (ek: çerçeve payı)"""
        v = np.asarray(v, float); g = s.g + ek; vs = s.v1 - s.g; y = np.where((v > s.v0 - ek) & (v < s.v1 + ek), g, 0.0)
        return np.where(v > vs, np.sqrt(np.clip(g * g - (v - vs) ** 2, 0, None)), y) if s.kemer else y


def or_(Y, f, L, v0, v1, mat='tas', sira=(.070, .118), en=(.090, .245), derz=.0055, cik=.0060, derin=.042, r=.0095, delik=(), halka=False, ust=None, akis=(), puruz=.0042, zemin='harc', oyna=.5):
    """Sıra sıra örgü. ust(v) → (u0, u1): o yükseklikte duvarın genişliği (üçgen alınlık). akis: [(v, boy, güç)] yağmur izinin başladığı yerler"""
    g = Y.r; C, H = [], []; v = v0
    while v < v1 - 1e-4:
        h = sira[0] + (sira[1] - sira[0]) * g.random()
        if v1 - v - h < sira[0] * .8: h = v1 - v
        vm = v + h / 2; a, b = ust(vm) if ust else (0.0, L); bos = sorted((d.u - q, d.u + q) for d in delik for q in [float(max(d.yari(vm, d.c * .72), d.yari(v + h * .15, d.c * .55), d.yari(v + h * .85, d.c * .55)))] if q > 0); par, x = [], a
        for p, q in bos:
            if p > x: par.append((x, min(p, b)))
            x = max(x, q)
        if x < b: par.append((x, b))
        for p, q in par:
            x = p
            while x < q - 1e-4:
                e = en[0] + (en[1] - en[0]) * g.random() ** 1.3
                if q - x - e < en[0] * .75: e = q - x
                C.append((x + e / 2, 0, vm)); H.append((e / 2 - derz / 2, derin / 2, h / 2 - derz / 2)); x += e
        v += h
    if C:
        C, H = np.array(C), np.array(H); H[:, 0] = np.maximum(H[:, 0], .006); C[:, 1] = -derin / 2 + cik * (g.random(len(C)) - .35) * 1.6; lek = (lambda u, z: np.clip(sum((q * np.clip(1 - (t - z) / b, 0, 1) * (z < t + .02) for t, b, q in akis), 0 * z), 0, 1)) if akis else (lambda u, z: 0 * z)
        blok(Y, mat, C, H, f, r, (2, 1, 1), puruz=puruz, leke=lek, oyna=oyna, dus=False); deri(Y, f, 0, L, v0, v1, .002, delik, ust, mat)
    if zemin: sirt(Y, f, 0, L, v0, v1, -derz * 1.35 - .004, delik, mat=zemin, ust=ust, dus=False)


def sirt(Y, f, u0, u1, v0, v1, w, delik=(), adim=.045, mat='harc', ust=None, dus=True):
    """Taşların arkasındaki harç yüzeyi: deliklerde ve hasarda açık"""
    n, m = max(2, int((u1 - u0) / adim)), max(2, int((v1 - v0) / adim)); u, v = np.linspace(u0, u1, n + 1), np.linspace(v0, v1, m + 1); U, V = np.meshgrid(u, v); U, V = U.ravel(), V.ravel()
    q = w + .0035 * gurultu(U, V, U * 0, 13, 4, 3); P = f(U, q, V); i = np.arange((n + 1) * m).reshape(m, n + 1)[:, :-1].ravel(); F = np.stack([i, i + 1, i + n + 2, i + n + 1], 1); cu, cv = U[F].mean(1), V[F].mean(1); kal = np.ones(len(F), bool)
    for d in delik: kal &= ~(np.abs(cu - d.u) < d.yari(cv, d.c * .45))
    if ust: a, b = np.array([ust(z) for z in cv]).T; kal &= (cu > a) & (cu < b)
    if Y.hasar: kal &= ~Y.dusen(P[F].mean(1))
    Y.ekle(mat, P, F[kal], np.stack([U, q, V], 1), .5, .5, dus=False)
    if dus: deri(Y, f, u0, u1, v0, v1, w, delik, ust, mat)


def sira_blok(Y, f, L, v, h, dis, derin, mat='tas2', en=(.20, .34), r=.012, akis=None, puruz=.004, u0=0.0, bic=None):
    """Tek sıra uzun taş: silme, denizlik, mazgal altı"""
    g = Y.r; C, H = [], []; x = u0
    while x < u0 + L - 1e-4:
        e = en[0] + (en[1] - en[0]) * g.random(); e = u0 + L - x if u0 + L - x - e < en[0] * .7 else e; C.append((x + e / 2, dis - derin / 2, v + h / 2)); H.append((e / 2 - .0025, derin / 2, h / 2)); x += e
    blok(Y, mat, C, H, f, r, (2, 1, 1), arka=True, puruz=puruz, leke=(lambda u, z: 0 * u + (akis or 0)), oyna=.35, bic=bic, dus=False); sade(Y, mat, (u0 + L / 2, dis - derin / 2, v + h / 2), (L / 2 - .0025, derin / 2, h / 2), f, bic, 28, .006)


def kose(Y, x, y, sx, sy, v0, v1, sev=None, boy=(.20, .115), h=(.095, .135), mat='tas2', dis=.0055):
    """Köşe taşları: bir uzun bir kısa. sx, sy: köşenin dışa baktığı yön (±1)"""
    g = Y.r; v, i = v0, 0
    while v < v1 - 1e-4:
        e = h[0] + (h[1] - h[0]) * g.random(); e = v1 - v if v1 - v - e < h[0] * .8 else e; a, b = (boy if i % 2 else boy[::-1]); a, b = a * (.88 + .24 * g.random()), b * (.88 + .24 * g.random()); k = float(sev(v + e / 2)) if sev else 0
        blok(Y, mat, [(x + sx * (k + dis - a / 2), y + sy * (k + dis - b / 2), v + e / 2)], [(a / 2, b / 2, e / 2 - .003)], dunya, .013, (1, 1, 1), arka=True, puruz=.0052, oyna=.5, leke=lambda u, z: 0 * u + .12); v += e; i += 1


def kemer(Y, f, d, kal=.070, derin=.10, dis=.010, n=None, mat='tas2', r=.008):
    """Açıklığın çevresi: yan taşlar, kemer taşları, denizlik"""
    g = d.g; vs = d.v1 - g if d.kemer else d.v1; r_ = Y.r; C, H = [], []
    for s in (-1, 1):
        v, i = d.v0, 0
        while v < vs - 1e-4:
            h = min(.075 + .035 * r_.random(), vs - v); h = vs - v if vs - v - h < .04 else h; e = kal * (1.25 if i % 2 else .85); C.append((d.u + s * (g + e / 2), dis - derin / 2, v + h / 2)); H.append((e / 2, derin / 2, h / 2 - .0022)); v += h; i += 1
    blok(Y, mat, C, H, f, r, (1, 1, 1), arka=True, puruz=.0035, oyna=.25, dus=False); sade(Y, mat, [(d.u + s * (g + kal * .525), dis - derin / 2, (d.v0 + vs) / 2) for s in (-1, 1)], np.tile([kal * .525, derin / 2, (vs - d.v0) / 2], (2, 1)), f)
    if d.kemer:
        n = n or max(5, int(math.pi * g / .055) | 1); a = (np.arange(n) + .5) / n * math.pi; gm = g + kal / 2; kemer_f = lambda u, w, v: f(d.u + (gm + v) * np.cos(u / gm), w, vs + (gm + v) * np.sin(u / gm)); kk = kal * np.where(np.arange(n) == n // 2, 1.28, 1.0)
        blok(Y, mat, np.stack([a * gm, 0 * a + dis - derin / 2 + (.006 * (np.arange(n) == n // 2)), (kk - kal) / 2], 1), np.stack([0 * a + math.pi * gm / n / 2 - .0022, 0 * a + derin / 2, kk / 2], 1), kemer_f, r, (1, 1, 1), arka=True, puruz=.0032, oyna=.2, dus=False); sade(Y, mat, (math.pi * gm / 2, dis - derin / 2, 0), (math.pi * gm / 2, derin / 2, kal / 2), kemer_f, en=8, tol=.004)
    else: blok(Y, mat, [(d.u, dis - derin / 2, d.v1 + kal * .55)], [(g + kal * 1.15, derin / 2, kal * .55)], f, r, (3, 1, 1), arka=True, puruz=.004, oyna=.2)
    blok(Y, mat, [(d.u, dis + .012 - derin / 2, d.v0 - .020)], [(g + kal * .95, derin / 2 + .012, .020)], f, r, (3, 1, 1), arka=True, puruz=.003, oyna=.2)


def _yol(d, n=14):
    """Açıklığın iç çizgisi (u, v): sol alttan sağ alta, kemer üstten"""
    g = d.g; vs = d.v1 - g if d.kemer else d.v1; P = [(d.u - g, d.v0), (d.u - g, vs)] + ([(d.u - g * math.cos(a), vs + g * math.sin(a)) for a in np.linspace(0, math.pi, n)[1:-1]] if d.kemer else []) + [(d.u + g, vs), (d.u + g, d.v0)]; return np.array(P)


def pencere(Y, f, d, derin=.13, parmak=True, dolu='cam', **k):
    """Çerçeve, derin yan yüzler, ışıklı cam ve demir parmaklık"""
    if Y.hasar and Y.dusen(f(np.array([d.u]), np.array([0.]), np.array([(d.v0 + d.v1) / 2])))[0]: return
    kemer(Y, f, d, **k); P = _yol(d); P = np.vstack([P, P[:1]]); m = len(P); W = np.linspace(.0, -derin, 5); U = np.tile(P[:, 0], 5); V = np.tile(P[:, 1], 5); w = np.repeat(W, m); i = np.arange(m * 4).reshape(4, m)[:, :-1].ravel()
    Y.ekle('harc', f(U, w, V), np.stack([i, i + 1, i + m + 1, i + m], 1), np.stack([U, w, V], 1), dus=False)
    if Y.D is not None: p = _yol(d, 8); p = np.vstack([p, p[:1]]); n = len(p); j = np.arange(n - 1); Y.dus('harc', np.vstack([f(p[:, 0], 0 * p[:, 0], p[:, 1]), f(p[:, 0], 0 * p[:, 0] - derin, p[:, 1])]), np.stack([j, j + 1, j + n + 1, j + n], 1), 'deri')
    q = np.vstack([P[:-1], [[d.u, (d.v0 + d.v1) / 2]]]); n = len(q); j = np.arange(n - 1); w = np.full(n, -derin + .002); Y.ekle(dolu, f(q[:, 0], w, q[:, 1]), np.stack([j, (j + 1) % (n - 1), np.full(n - 1, n - 1), np.full(n - 1, n - 1)], 1), np.stack([q[:, 0], w, q[:, 1]], 1), Y.r.random(), .5, dus='deri')
    if d.isik: Y.isik.append((f(np.array([d.u]), np.array([.05]), np.array([(d.v0 + d.v1) / 2]))[0], d.g))
    if parmak:
        h = d.v1 - d.v0; C = [(d.u, -derin * .55, (d.v0 + d.v1) / 2)]; H = [(.0042, .0042, h / 2)]
        for t in np.arange(1, max(2, round(h / .075))) / max(2, round(h / .075)): v = d.v0 + h * t; C.append((d.u, -derin * .55, v)); H.append((float(d.yari(v)), .0036, .0036))
        blok(Y, 'demir', C, H, f, .003, (1, 1, 1), arka=True, puruz=0, oyna=0)


def mazgal(Y, f, L, v, h=.215, en=.175, bosluk=.115, dis=0.0, derin=.115, alt=.12, halka=False, mat='tas', sapka=True, u0=0.0):
    """Alçak korkuluk + dişler + eğimli başlık taşı"""
    g = Y.r; sira_blok(Y, f, L, v, alt * .52, dis, derin, mat, (.12, .22), u0=u0); sira_blok(Y, f, L, v + alt * .52, alt * .48, dis, derin, mat, (.12, .22), u0=u0); v += alt
    n = max(2, round((L + (0 if halka else bosluk)) / (en + bosluk))); ad = L / n if halka else (L + bosluk) / n; e = ad - bosluk; C, H, S, T = [], [], [], []
    for i in range(n):
        u = u0 + (i + .5) * ad if halka else u0 + i * ad + e / 2; z = v
        for k in range(2):
            hh = h / 2; kes = (.38 + .24 * g.random()) if k % 2 == i % 2 else None
            for a, b in ([(0, kes), (kes, 1)] if kes else [(0, 1)]): C.append((u - e / 2 + (a + b) / 2 * e, dis - derin / 2, z + hh / 2)); H.append(((b - a) * e / 2 - .002, derin / 2, hh / 2 - .002))
            z += hh
        S.append((u, dis - derin / 2, z + .018)); T.append((e / 2 + .010, derin / 2 + .013, .019))
    blok(Y, mat, C, H, f, .010, (2, 1, 1), arka=True, puruz=.0046, oyna=.6, leke=lambda u, z: 0 * u + .35, dus=False); k = np.array(S); k[:, 2] = v + h / 2; sade(Y, mat, k, np.tile([e / 2 - .002, derin / 2, h / 2 - .001], (n, 1)), f, tol=.006)
    if sapka: blok(Y, 'tas2', S, T, f, .010, (2, 2, 1), arka=True, puruz=.0038, oyna=.7, leke=lambda u, z: 0 * u + .15, bic=lambda P, c, H: P + np.stack([0 * P[..., 0], 0 * P[..., 0], np.where(P[..., 2] > 0, .022 * (1 - np.abs(P[..., 1] / H[..., 1]) ** 1.5), 0)], -1))
    return v + h + .04


def konsol(Y, f, L, v, dis=.075, ad=.135, h=.135, en=.030, mat='tas2', halka=False, u0=0.0):
    """Mazgalı taşıyan kademeli taş dirsekler (v: üst kotu)"""
    n = max(2, round(L / ad)); u = u0 + (np.arange(n) + .5) * L / n; C, H = [], []
    for k in range(3): p = dis * (k + 1) / 3; z = v - h + h * (k + .5) / 3; C.append(np.stack([u, 0 * u + p / 2 - .03, 0 * u + z], 1)); H.append(np.tile([en, p / 2 + .03, h / 6 - .001], (n, 1)))
    blok(Y, mat, np.vstack(C), np.vstack(H), f, .012, (1, 1, 1), arka=True, puruz=.003, oyna=.4, leke=lambda u, z: 0 * u + .45)


# ================================================================ çatı
def kiremit(Y, f, S, genis, adim=.062, en=.070, mat=None, kal=.0060, seyrek=.012, on=None):
    """f(u, w, v): v saçaktan tepeye. genis(v) → (u0, u1); sıralar yarım kiremit kaydırılır"""
    mat = mat or Y.cati; g = Y.r; n = max(1, int(round(S / adim))); C, H = [], []
    for i in range(n):
        v = (i + .5) * S / n; a, b = genis(v); L = b - a
        if L < .012: continue
        m = max(1, int(round(L / en))); e = L / m; k = np.arange(-1 if i % 2 else 0, m) + (.5 if i % 2 else 0); u0, u1 = np.maximum(a + k * e, a), np.minimum(a + (k + 1) * e, b); t = u1 - u0 > e * .12; u0, u1 = u0[t], u1[t]; q = len(u0); ek = g.normal(0, .0042, q)
        C.append(np.stack([(u0 + u1) / 2 + g.normal(0, .0012, q), kal * 1.9 + g.random(q) * .0035, np.full(q, v) - adim * .28 + ek], 1)); H.append(np.stack([(u1 - u0) / 2 - .0016, np.full(q, kal * .5) * (.8 + .5 * g.random(q)), np.full(q, adim * .86) + ek * .5], 1))
    C, H = np.vstack(C), np.vstack(H); t = g.random(len(C)) > seyrek; blok(Y, mat, C[t], H[t], f, .0024, (2, 1, 2), arka=True, puruz=.0021, frek=26, oyna=.9, egim=kal * 1.25, dus=False)
    if Y.D is not None: a, b = genis(-adim * .55); deri(Y, f, min(a, genis(S)[0]), max(b, genis(S)[1]), -adim * .55, S, kal * 1.9 + .0045, (), genis, mat); dudak(Y, f, a, b, -adim * .55, kal * 1.9 + .0045, -.003, mat)


def kulah(Y, c, z, R, H, sacak=.10, kat=None, adim=.062, uc=True, bayrak=None):
    """Konik külah: saçakta hafif açılan arduvaz çatı, kurşun tepe, demir uç"""
    t = np.linspace(0, 1, 60); r = R * ((1 - t) * (1 - .10 * np.sin(math.pi * t)) + 0) ; r = r + sacak * R * np.clip(1 - t / .22, 0, 1) ** 2; zt = z + H * t - .30 * sacak * R * np.clip(1 - t / .22, 0, 1) ** 2; s = np.r_[0, np.cumsum(np.hypot(np.diff(r), np.diff(zt)))]; S = s[-1]
    dr, dz = np.gradient(r, s), np.gradient(zt, s); rn = lambda v: np.interp(v, s, r); g = Y.r; n = int(round(S / adim))
    def yuz(a_olc):
        def f(u, w, v): a = u / a_olc; q = np.interp(v, s, r) + w * np.interp(v, s, dz); return np.stack([c[0] + q * np.cos(a), c[1] + q * np.sin(a), np.interp(v, s, zt) - w * np.interp(v, s, dr) + np.minimum(v, 0) * .4], -1)
        return f
    for i in range(n):
        v = (i + .5) * S / n; q = float(rn(v)); m = max(7, int(round(2 * math.pi * q / .068)))
        if q < .018: continue
        L = 2 * math.pi * q; e = L / m; u = (np.arange(m) + .5 * (i % 2) + g.random() * .2) * e; ek = g.normal(0, .0042, m); k = g.random(m) > .010
        blok(Y, Y.cati, np.stack([u + g.normal(0, .001, m), .0112 + g.random(m) * .0035, v - adim * .28 + ek], 1)[k], np.stack([np.full(m, e / 2 - .0014), .0030 * (.8 + .5 * g.random(m)), np.full(m, adim * .86)], 1)[k], yuz(q), .0024, (2, 1, 2), arka=True, puruz=.0021, frek=26, oyna=.7, egim=.0075, dus=False)
    if Y.D is not None: fk = yuz(1.0); deri(Y, fk, 0, 2 * math.pi, -.034, S * .97, .0155, mat=Y.cati, tol=.009); dudak(Y, fk, 0, 2 * math.pi, -.034, .0155, -.003, Y.cati, .009)
    dis_, F = _donel(np.r_[r - .004], zt - .004, 48, c); Y.ekle('ahsap1', dis_, F, dis_, dus=False); ic, F = _donel(np.array([.02, R * (1 + sacak) - .012]), np.array([z + .03, z - .30 * sacak * R - .012]), 48, c); Y.ekle('ahsap1', ic, F, ic, dus=36)
    m = 20; a = np.arange(m) / m * 2 * math.pi
    for q in a: d = np.array([math.cos(q), math.sin(q), 0]); kiris(Y, np.array([*c, z - .035]) + d * (R * .72), np.array([*c, z - .30 * sacak * R - .022]) + d * (R * (1 + sacak) - .012), .017, .022, tur=1)
    tepe = z + H; P = np.array([(.030, -.075), (.024, -.030), (.012, .010), (.020, .028), (.012, .046), (.0055, .055), (.0045, .19), (.0008, .235)]); V, F = _donel(P[:, 0], P[:, 1] + tepe, 14, c); Y.ekle('kursun', V, F, V)
    if bayrak: direk = tepe + .02; flama(Y, (*c, direk), **bayrak)
    return tepe


def _donel(r, z, n, c):
    a = np.arange(n) / n * 2 * math.pi; m = len(r); V = np.stack([c[0] + np.outer(r, np.cos(a)), c[1] + np.outer(r, np.sin(a)), np.repeat(np.asarray(z)[:, None], n, 1)], -1).reshape(-1, 3); i, j = np.meshgrid(np.arange(m - 1), np.arange(n), indexing='ij'); k = (j + 1) % n
    return V, np.stack([i * n + j, i * n + k, (i + 1) * n + k, (i + 1) * n + j], -1).reshape(-1, 4)


def egik(o, ex, yuk, geri, L):
    """Eğimli çatı yüzü. o: saçağın sol ucu (x, y, z), ex: saçak yönü; yuk kadar yükselirken geri kadar içeri çekilir"""
    ex = np.array([*ex, 0], float); n = np.array([ex[1], -ex[0], 0]); S = math.hypot(yuk, geri); up = (np.array([0, 0, 1.]) * yuk - n * geri) / S; d = n * yuk / S + np.array([0, 0, 1.]) * geri / S; f = eksen(o, ex, d, up); f.S = S; f.L = L; return f


def besik(Y, cx, cy, hx, hy, z, H, yon='y', sacak=.075, mahya=True, mat=None, adim=.062):
    """İki yana eğimli çatı. yon: mahya yönü. hx, hy: duvar yarı boyları"""
    mat = mat or Y.cati
    if yon == 'y': yuzler = [((cx + hx, cy - hy), (0, 1), hx, 2 * hy), ((cx - hx, cy + hy), (0, -1), hx, 2 * hy)]; m0, m1 = (cx, cy - hy), (cx, cy + hy)
    else: yuzler = [((cx - hx, cy - hy), (1, 0), hy, 2 * hx), ((cx + hx, cy + hy), (-1, 0), hy, 2 * hx)]; m0, m1 = (cx - hx, cy), (cx + hx, cy)
    for (x, y), ex, g, L in yuzler:
        k = H / g; n = np.array([ex[1], -ex[0]]); o = (x + n[0] * sacak, y + n[1] * sacak, z - k * sacak); f = egik(o, ex, H + k * sacak, g + sacak, L); kiremit(Y, f, f.S, lambda v: (0, L), adim, mat=mat); _levha(Y, f, 0, L, 0, f.S, -.004, 'ahsap1'); _levha(Y, f, 0, L, 0, f.S, -.022, 'ahsap1')
        for u in np.arange(.05, L, .15): kiris(Y, f(np.array(u), np.array(-.030), np.array(.012)), f(np.array(u), np.array(-.030), np.array(.16)), .018, .026, tur=1)
    if mahya:
        a, b = np.array([*m0, z + H + .012]), np.array([*m1, z + H + .012]); L = np.linalg.norm(b - a); n = int(L / .085); e = L / n; d = (b - a) / L; yan = np.cross(d, [0, 0, 1]); f = eksen(a, d, yan, (0, 0, 1)); u = (np.arange(n) + .5) * e
        blok(Y, mat, np.stack([u, 0 * u, 0 * u + .006], 1), np.tile([e * .56, .036, .008], (n, 1)), f, .005, (1, 3, 1), arka=True, puruz=.0022, oyna=.9, bic=lambda P, c, H: P - np.stack([0 * P[..., 0], 0 * P[..., 0], np.abs(P[..., 1]) * .95], -1))


def kirma(Y, cx, cy, hx, hy, z, H, sacak=.09, mat=None, adim=.062):
    """Dört yana eğimli piramit çatı"""
    mat = mat or Y.cati
    for (x, y), ex, g, h in (((cx - hx, cy - hy), (1, 0), hy, hx), ((cx + hx, cy - hy), (0, 1), hx, hy), ((cx + hx, cy + hy), (-1, 0), hy, hx), ((cx - hx, cy + hy), (0, -1), hx, hy)):
        k = H / g; n = np.array([ex[1], -ex[0]]); e = np.array(ex); L = 2 * h + 2 * sacak * h / g; o = np.array([x, y]) + n * sacak - e * sacak * h / g; f = egik((*o, z - k * sacak), ex, H + k * sacak, g + sacak, L); S = f.S; gen = lambda v, L=L, S=S: (L / 2 * v / S, L - L / 2 * v / S); kiremit(Y, f, S, gen, adim, mat=mat)
        u = np.array([0, L, L / 2, L / 2]); v = np.array([0, 0, S, S]); w = np.full(4, -.004); P = f(u, w, v); Y.ekle('ahsap1', P, [[0, 1, 2, 3]], np.stack([u, w, v], 1), dus=False); w = w - .018; P = f(u, w, v); Y.ekle('ahsap1', P, [[0, 1, 2, 3]], np.stack([u, w, v], 1), dus='deri')
        m = int(S / .075); t = (np.arange(m) + .5) / m; a, b = f(np.zeros(1), np.zeros(1), np.zeros(1))[0], f(np.array([L / 2]), np.zeros(1), np.array([S]))[0]; d = (b - a) / np.linalg.norm(b - a); q = np.cross(d, [0, 0, 1]); q /= np.linalg.norm(q); up = np.cross(q, d); fk = eksen(a, q, up, d); SS = np.linalg.norm(b - a)
        blok(Y, mat, np.stack([0 * t, 0 * t + .026, t * SS], 1), np.tile([.034, .0065, SS / m * .62], (m, 1)), fk, .004, (3, 1, 1), arka=True, puruz=.002, oyna=1.0, egim=.004, bic=lambda P, c, H: P - np.stack([0 * P[..., 0], np.abs(P[..., 0]) * .75, 0 * P[..., 0]], -1))


def _levha(Y, f, u0, u1, v0, v1, w, mat, n=6):
    U, V = np.meshgrid(np.linspace(u0, u1, n + 1), np.linspace(v0, v1, n + 1)); U, V = U.ravel(), V.ravel(); q = np.full(len(U), w); P = f(U, q, V); i = np.arange((n + 1) * n).reshape(n, n + 1)[:, :-1].ravel(); F = np.stack([i, i + 1, i + n + 2, i + n + 1], 1)
    if Y.hasar: F = F[~Y.dusen(P[F].mean(1))]
    Y.ekle(mat, P, F, np.stack([U, q, V], 1)[:, [0, 1, 2]], dus=False)
    if w < -.01: deri(Y, f, u0, u1, v0, v1, w, mat=mat, yon=-1)


# ================================================================ ahşap, demir, bez
def kiris(Y, a, b, en, kal, ust=(0, 0, 1), tur=None, r=None, puruz=.0022, mat=None, bol=None, iki=None):
    """a → b arası kaba yontulmuş kiriş ya da kalas"""
    a, b = np.array(a, float).reshape(3), np.array(b, float).reshape(3); L = np.linalg.norm(b - a); d = (b - a) / L; X = np.cross(d, ust); X = np.cross(d, (1, 0, 0) if np.linalg.norm(X) < .05 else ust); X /= np.linalg.norm(X); Z = np.cross(X, d); f = eksen((a + b) / 2, X, Z, d)
    if Y.hasar and L > .5:                       # uzun kalas hasarda kırılır: parçalara bölünüp denetlenir
        n = int(L / .22) + 1; t = (np.arange(n) + .5) / n; P = a + (b - a) * t[:, None]; q = Y.dusen(P)
        if q.any() and not q.all():
            i = np.flatnonzero(~q); k = np.split(i, np.flatnonzero(np.diff(i) > 1) + 1); h, Y.hasar = Y.hasar, []
            for s in k: kiris(Y, a + (b - a) * (s[0] / n), a + (b - a) * ((s[-1] + 1) / n), en, kal, ust, tur, r, puruz, mat, bol, iki)
            Y.hasar = h; return
    blok(Y, mat or f'ahsap{Y.r.integers(3) if tur is None else tur}', [(0, 0, 0)], [(en / 2, kal / 2, L / 2)], f, r or min(en, kal) * .16, bol or (1, 1, max(2, min(14, int(L / .05)))), arka=True, puruz=min(puruz, min(en, kal) * .09), frek=9, oyna=0, iki=iki)


def kalaslar(Y, f, u0, u1, v0, v1, w=.0, en=.085, kal=.020, delik=(), tur=None, dik=True, ust=None):
    """Yan yana kalas kaplama (dik: kalaslar yukarı). Delikte kesilir"""
    g = Y.r; a0, a1, b0, b1 = (u0, u1, v0, v1) if dik else (v0, v1, u0, u1); n = max(1, round((a1 - a0) / en)); e = (a1 - a0) / n
    for i in range(n):
        m = a0 + (i + .5) * e; p, q = b0, b1
        if ust and dik: q = min(q, ust(m))
        kes = [(d.v0, d.v1) if dik else (d.u - d.g, d.u + d.g) for d in delik if (abs(m - d.u) < d.g if dik else d.v0 < m < d.v1)]; par = [(p, q)]
        for s, t in kes: par = [y for x in par for y in ((x[0], min(x[1], s)), (max(x[0], t), x[1])) if y[1] - y[0] > .02]
        for s, t in par:
            s2, t2 = s - g.random() * .010, t + g.random() * .010; uw = lambda x: (m, x) if dik else (x, m); P = [f(np.array(uw(x)[0]), np.array(w + kal / 2 + g.random() * .003), np.array(uw(x)[1])) for x in (s2, t2)]; n_ = f(np.array(uw(s)[0]), np.array(w + .1), np.array(uw(s)[1])) - f(np.array(uw(s)[0]), np.array(w), np.array(uw(s)[1])); kiris(Y, P[0], P[1], e - .004, kal, ust=n_, tur=tur)


def civi(Y, P, n, r=.0055):
    """Perçin/çivi başları: P (k×3), n dışa yön"""
    P = np.atleast_2d(P); n = np.array(n, float); n /= np.linalg.norm(n); X = np.cross(n, (0, 0, 1) if abs(n[2]) < .9 else (1, 0, 0)); X /= np.linalg.norm(X); Z = np.cross(n, X)
    for p in P: blok(Y, 'demir', [(0, r * .3, 0)], [(r, r * .55, r)], eksen(p, X, n, Z), r * .5, (1, 1, 1), arka=True, puruz=0, oyna=0)


def kapi(Y, f, d, w=-.075, kanat=2):
    """Ağır kapı: dik kalaslar, demir kuşaklar, perçinler, halka"""
    n = max(4, round(2 * d.g / .072)); e = 2 * d.g / n
    for i in range(n):
        u = d.u - d.g + (i + .5) * e; h = float(d.v0 + max(.05, (d.v1 - d.g if d.kemer else d.v1) - d.v0 + (math.sqrt(max(0, d.g ** 2 - (abs(u - d.u) + e * .3) ** 2)) if d.kemer else 0))); a, b = (f(np.array(u), np.array(w), np.array(z)) for z in (d.v0, h)); m = f(np.array(u), np.array(w + .1), np.array(d.v0)) - a; kiris(Y, a, b, e - .003, .030, ust=m, tur=1)
    for t in (.16, .48, .78):
        v = d.v0 + (d.v1 - d.v0) * t; q = float(d.yari(v)) - .012; k = np.linspace(-q, q, 9); m = f(np.array(d.u), np.array(w + .1), np.array(v)) - f(np.array(d.u), np.array(w), np.array(v)); blok(Y, 'demir', [(d.u, w + .0225, v)], [(q, .0055, .014)], f, .003, (6, 1, 1), arka=True, puruz=.001, oyna=0); civi(Y, f(d.u + k, 0 * k + w + .029, 0 * k + v), m)
    if kanat == 2: blok(Y, 'demir', [(d.u, w + .021, (d.v0 + d.v1) / 2)], [(.007, .004, (d.v1 - d.v0) / 2 - .01)], f, .003, (1, 1, 4), arka=True, puruz=0, oyna=0)
    t = np.linspace(0, 2 * math.pi, 15)[:-1]; P = f(d.u + .055 + .026 * np.cos(t), 0 * t + w + .034, d.v0 + (d.v1 - d.v0) * .42 + .026 * np.sin(t)); boru(Y, 'demir', np.vstack([P, P[:2]]), .0042, 6)


def boru(Y, mat, P, r, n=8, renk=None):
    P = np.asarray(P, float); m = len(P); r = np.broadcast_to(np.asarray(r, float), (m,)); _sade_boru(Y, mat, P, r, n); t = np.gradient(P, axis=0); t /= np.linalg.norm(t, axis=1)[:, None] + 1e-12; a = np.empty((m, 3)); u = np.cross(t[0], [0, 0, 1] if abs(t[0][2]) < .9 else [1, 0, 0]); a[0] = u / np.linalg.norm(u)
    for i in range(1, m): u = a[i - 1] - t[i] * (a[i - 1] @ t[i]); a[i] = u / (np.linalg.norm(u) + 1e-12)
    b = np.cross(t, a); w = np.arange(n) / n * 2 * math.pi; V = (P[:, None] + (a[:, None] * np.cos(w)[None, :, None] + b[:, None] * np.sin(w)[None, :, None]) * r[:, None, None]).reshape(-1, 3); i, j = np.meshgrid(np.arange(m - 1), np.arange(n), indexing='ij'); k = (j + 1) % n; yol = np.r_[0, np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))]
    Y.ekle(mat, V, np.stack([i * n + j, i * n + k, (i + 1) * n + k, (i + 1) * n + j], -1).reshape(-1, 4), np.stack([np.tile(np.cos(w), m) * np.repeat(r, n) + P[0, 0], np.tile(np.sin(w), m) * np.repeat(r, n) + P[0, 1], np.repeat(yol, n)], 1), Y.r.random(), Y.r.random(), dus=False)


def _sade_boru(Y, mat, P, r, n):
    """Borunun sade gövdesi: düz giden halkalar atılır, 3-7 kenar. İnce ve sık sarılan ip yalnız dokuya pişer"""
    m = len(P); R = float(r.max())
    if Y.D is None or R < .0028 or (mat == 'halat' and m > 10): return
    tol = max(.0035, R * .22); Q_ = np.c_[P, r]; kal = {0, m - 1}; yig = [(0, m - 1)]
    while yig:
        i, j = yig.pop()
        if j - i < 2: continue
        t = np.linalg.norm(P[i + 1:j] - P[i], axis=1); L = np.r_[0, np.cumsum(np.linalg.norm(np.diff(P[i:j + 1], axis=0), axis=1))]; k = (L[1:-1] / max(L[-1], 1e-9))[:, None]; d = np.linalg.norm(Q_[i + 1:j] - (Q_[i] * (1 - k) + Q_[j] * k), axis=1); q = int(d.argmax())
        if d[q] > tol: q += i + 1; kal.add(q); yig += [(i, q), (q, j)]
    i = sorted(kal); P, r = P[i], r[i]; m = len(P); n = min(n, 7 if R > .045 else 6 if R > .02 else 4 if R > .008 else 3)
    t = np.gradient(P, axis=0); t /= np.linalg.norm(t, axis=1)[:, None] + 1e-12; a = np.empty((m, 3)); u = np.cross(t[0], [0, 0, 1] if abs(t[0][2]) < .9 else [1, 0, 0]); a[0] = u / (np.linalg.norm(u) + 1e-12)
    for q in range(1, m): u = a[q - 1] - t[q] * (a[q - 1] @ t[q]); a[q] = u / (np.linalg.norm(u) + 1e-12)
    b = np.cross(t, a); w = np.arange(n) / n * 2 * math.pi; r = r / math.cos(math.pi / n) ** .5; V = (P[:, None] + (a[:, None] * np.cos(w)[None, :, None] + b[:, None] * np.sin(w)[None, :, None]) * r[:, None, None]).reshape(-1, 3); I, J = np.meshgrid(np.arange(m - 1), np.arange(n), indexing='ij'); k = (J + 1) % n
    F = [np.stack([I * n + J, I * n + k, (I + 1) * n + k, (I + 1) * n + J], -1).reshape(-1, 4)]
    if R > .008:
        for q, s_ in ((0, -1), (m - 1, 1)):
            if r[q] > .003: h = q * n + np.arange(n)[::s_]; F.append(np.stack([np.full(n - 2, h[0]), h[1:-1], h[2:], h[2:]], 1))
    Y.dus(mat, V, np.concatenate(F), 'kutu')


def direk(Y, a, b, r0, r1, tur=1, n=12, sivri=0.0, egri=.004):
    """Yuvarlak ağaç direk; sivri: b ucunda yontulmuş boy"""
    a, b = np.array(a, float), np.array(b, float); L = np.linalg.norm(b - a); m = max(6, int(L / .05)) + 1; t = np.linspace(0, 1, m); g = Y.r.random(2) * 6; P = a + (b - a) * t[:, None]; P[:, 0] += egri * np.sin(t * 5 + g[0]); P[:, 1] += egri * np.sin(t * 6 + g[1]); r = r0 + (r1 - r0) * t; r = r * np.clip((1 - t) * L / sivri, .05, 1) if sivri else r
    if Y.hasar:
        q = Y.dusen(P)
        if q.any(): i = int(np.argmax(q)); P, r = P[:i], r[:i]
        if len(P) < 3: return
    P = np.vstack([P, P[-1:] + (b - a) / L * 1e-4]); r = np.r_[r, 1e-4]; boru(Y, f'ahsap{tur}', P, r, n)


def _arma(x, z, s):
    from asker import kule
    return kule(x, z, s)


ALTIN = np.array([.50, .32, .085])


def _bez(Y, P, uv, renk, F, izgara=None):
    """izgara: (sütun, satır, sade sütun, sade satır): komutan gözünün seyrek kumaşı aynı köşelerden seçilir"""
    Y.ekle('bez', P, F, np.stack([uv[:, 0], uv[:, 0] * 0, uv[:, 1]], 1), .5, .5, uv=uv, boya=renk, dus=True if izgara is None else False)
    if izgara and Y.D is not None:
        n, m, a, b = izgara; I = np.round(np.linspace(0, n, a + 1)).astype(int); J = np.round(np.linspace(0, m, b + 1)).astype(int); no = (J[:, None] * (n + 1) + I[None]).ravel(); i = np.arange((a + 1) * b).reshape(b, a + 1)[:, :-1].ravel(); Y.dus('bez', np.asarray(P)[no], np.stack([i, i + 1, i + a + 2, i + a + 1], 1), 'bez')


def flama(Y, o, boy=.42, en=.17, yon=(1, 0), direk_boy=.40, faz=0.0, catal=.36, arma=False):
    """Direk + dalgalanan çatallı flama. o: direğin dibi"""
    boy, en, direk_boy = boy * 1.45, en * 1.45, direk_boy * 1.18 + .06
    o = np.array(o, float); boru(Y, 'ahsap1', [o, o + [0, 0, direk_boy]], [.0095, .0070], 8); V, F = _donel(np.array([.0055, .012, .009, .0005]), np.array([0, .010, .024, .048]) + o[2] + direk_boy, 10, o[:2]); Y.ekle('altin', V, F, V)
    n, m = 64, 22; U, W = np.meshgrid(np.linspace(0, 1, n + 1), np.linspace(-1, 1, m + 1)); U, W = U.ravel(), W.ravel(); k = 1 - catal * np.clip(1 - np.abs(W) * 1.15, 0, 1); uu = U * k; d = np.array([*yon, 0], float); d /= np.linalg.norm(d); y = np.array([-d[1], d[0], 0])
    dal = .16 * boy * uu ** .8 * np.sin(uu * 8.2 + W * .5 + faz) + .05 * boy * uu * np.sin(uu * 19 + faz * 2 - W * 1.4); dus = -.20 * boy * uu ** 1.6 - .03 * boy * np.sin(uu * 7 + faz); h = en / 2 * (1 - .42 * uu); P = o + d * (uu * boy * .95)[:, None] + y * dal[:, None] + np.array([0, 0, 1.]) * (direk_boy - en / 2 - .012 + W * h + dus)[:, None]
    i = np.arange((n + 1) * m).reshape(m, n + 1)[:, :-1].ravel(); uv = np.stack([uu * boy, W * h], 1); C = np.tile(Y.takim, (len(P), 1)); C[(np.abs(W) > .84)] = ALTIN; C[np.abs(W) < .13] = (.42, .40, .35)
    if arma: a, k_ = _arma(uv[:, 0] - boy * .22, uv[:, 1], en / .30); C[a] = ALTIN; C[k_] = Y.takim * .3
    _bez(Y, P, uv, C, np.stack([i, i + 1, i + n + 2, i + n + 1], 1), (n, m, 11, 4))


def sancak(Y, f, u, v, en=.24, boy=.52, w=.035, tohum=0, arma=None):
    """Duvara asılı arma bezi: çubuk, püsküllü alt kenar, hafif dalga. arma(x, z, ölçek) → (altın, koyu) maske; yoksa kule"""
    n, m = 60, 110; U, V = np.meshgrid(np.linspace(-1, 1, n + 1), np.linspace(0, 1, m + 1)); U, V = U.ravel(), V.ravel(); alt = 1 - .13 * np.abs(U); q = w + .010 * np.sin(U * 5 + tohum + V * 1.5) * V + .006 * np.sin(U * 11 + V * 4 + tohum); P = f(u + U * en / 2 * (1 - .02 * V), q, v - V * boy * alt)
    i = np.arange((n + 1) * m).reshape(m, n + 1)[:, :-1].ravel(); x, z = U * en / 2, -V * boy * alt; C = np.tile(Y.takim, (len(P), 1)); C[(np.abs(U) > .86) | (V > .955)] = ALTIN; a, k = (arma or _arma)(x, z + boy * .43, en / .155); C[a] = ALTIN; C[k] = Y.takim * .3; _bez(Y, P, np.stack([x, z], 1), C, np.stack([i, i + 1, i + n + 2, i + n + 1], 1), (n, m, 6, 8))
    a, b = (f(np.array(u + s * (en / 2 + .025)), np.array(w), np.array(v + .004)) for s in (-1, 1)); boru(Y, 'ahsap1', [a, (a + b) / 2, b], .009, 8)
    for s in (-.7, .7): p, q = (f(np.array(u + s * en / 2), np.array(x), np.array(v + .006)) for x in (0.0, w + .012)); boru(Y, 'demir', [p, (p + q) / 2, q], .0045, 6)


def moloz(Y, c, R, n, h=.16, mat='moloz', boy=(.025, .085), tohum=1):
    """Dökülmüş taş yığını: tepeye doğru yükselen koni"""
    g = np.random.default_rng(tohum); q = R * np.sqrt(g.random(n)) ; a = g.random(n) * 2 * math.pi; s = boy[0] + (boy[1] - boy[0]) * g.random(n) ** 2.2; z = h * np.clip(1 - q / R, 0, 1) ** 1.2 * (.35 + .65 * g.random(n)) + s * .25
    for i in range(n):
        D = np.linalg.qr(g.normal(size=(3, 3)))[0]; f = eksen((c[0] + math.cos(a[i]) * q[i], c[1] + math.sin(a[i]) * q[i], c[2] + z[i]), *D); h_ = Y.hasar; Y.hasar = []; blok(Y, mat if g.random() > .25 else 'tas', [(0, 0, 0)], [s[i] * np.array([.62 + .4 * g.random(), .42 + .25 * g.random(), .36 + .2 * g.random()])], f, s[i] * .12, (2, 1, 1), arka=True, puruz=s[i] * .10, frek=14, oyna=0); Y.hasar = h_


def mesale(Y, f, u, v, w=.10):
    """Duvar meşalesi: demir kol + sap; alev yeri Y.isik'e yazılmaz, Y.ates'e yazılır"""
    a, b, c = (f(np.array(u), np.array(x), np.array(v + z)) for x, z in ((0, -.05), (w * .8, -.03), (w, .10))); boru(Y, 'demir', [a, b], .006, 6); boru(Y, 'ahsap1', [b - (c - b) * .4, c], [.009, .014], 8); V, F = _donel(np.array([.010, .024, .026, .010]), np.array([-.018, -.006, .012, .020]) + c[2], 10, c[:2]); Y.ekle('demir', V, F, V); Y.__dict__.setdefault('ates', []).append(c + np.array([0, 0, .015]))


# ================================================================ binanın çevresi
yer_f = lambda x, y: eksen((x, y, 0), (1, 0, 0), (0, 0, 1), (0, 1, 0))         # yer düzlemi: u → x, v → y, w → yukarı


def toprak(Y, cx, cy, rx, ry, us=3.0, z=.012, n=70, yol=None):
    """Ezilmiş toprak lekesi. yol: [(x0, x1, y0, y1)] kapıya giden patika"""
    U, V = np.meshgrid(np.linspace(-1.25, 1.25, n + 1), np.linspace(-1.25, 1.25, n + 1)); U, V = U.ravel(), V.ravel(); x, y = cx + U * rx, cy + V * ry; k = np.clip(1.22 - (np.abs(U) ** us + np.abs(V) ** us) ** (1 / us), 0, 1) * 1.9
    if yol: x0, x1, y0, y1 = yol; k = np.maximum(k, np.clip(1 - np.abs(x - (x0 + x1) / 2) / ((x1 - x0) / 2 + .12), 0, 1) * 1.8 * np.clip((y - y0) / .35, 0, 1) * (y < y1))
    i = np.arange((n + 1) * n).reshape(n, n + 1)[:, :-1].ravel(); F = np.stack([i, i + 1, i + n + 2, i + n + 1], 1); F = F[k[F].max(1) > .02]; P = np.stack([x, y, z + .008 * gurultu(x, y, 0 * x, 5, 7, 3)], 1); Y.ekle('toprak', P, F, P + Y.r.random(3) * 40, .5, .5, np.clip(k * .62, 0, 1))


def doseme(Y, x0, x1, y0, y1, olas, mat='moloz', boy=(.10, .19), kal=.022):
    """Yassı taş döşeme. olas(x, y) → 0..1: orada taş olma olasılığı"""
    g = Y.r; C, H = [], []; y = y0
    while y < y1:
        h = boy[0] + (boy[1] - boy[0]) * g.random() * .7; x = x0 - g.random() * boy[1]
        while x < x1: e = boy[0] + (boy[1] - boy[0]) * g.random(); C.append((x + e / 2, y + h / 2, e, h)); x += e
        y += h
    C = np.array(C); t = g.random(len(C)) < olas(C[:, 0], C[:, 1]); C = C[t]
    if len(C): n = len(C); blok(Y, mat, np.stack([C[:, 0], kal * (.05 + .35 * g.random(n)), C[:, 1]], 1), np.stack([C[:, 2] / 2 - .006, np.full(n, kal), C[:, 3] / 2 - .006], 1), yer_f(0, 0), .016, (2, 1, 2), arka=True, puruz=.009, frek=8, oyna=1.6)


def fici(Y, x, y, r=.095, h=.25, z=0.0, yatik=None):
    """Fıçı: bombeli tahtalar, demir çemberler. yatik: yan yatıksa yönü (derece)"""
    n = 14; f0 = (lambda u, w, v: np.stack([x + (r * (1 - .22 * (2 * v / h - 1) ** 2) + w) * np.cos(u), y + (r * (1 - .22 * (2 * v / h - 1) ** 2) + w) * np.sin(u), z + v], -1))
    if yatik is not None:
        a = math.radians(yatik); f0 = (lambda u, w, v: np.stack([x + (v - h / 2) * math.cos(a) - (r * (1 - .22 * (2 * v / h - 1) ** 2) + w) * np.cos(u) * math.sin(a), y + (v - h / 2) * math.sin(a) + (r * (1 - .22 * (2 * v / h - 1) ** 2) + w) * np.cos(u) * math.cos(a), z + r + (r * (1 - .22 * (2 * v / h - 1) ** 2) + w) * np.sin(u)], -1))
    u = (np.arange(n) + .5) / n * 2 * math.pi; ot = Y.r.integers(3); blok(Y, f'ahsap{ot}', np.stack([u, 0 * u - .005, 0 * u + h / 2], 1), np.tile([math.pi / n - .010, .007, h / 2], (n, 1)), f0, .002, (1, 1, 7), arka=True, puruz=.0010, frek=20, oyna=0)
    for v in (.10, .30, .70, .90): blok(Y, 'demir', [(0, .0045, h * v)], [(math.pi, .0022, .009)], f0, .0015, (26, 1, 1), arka=True, puruz=0, oyna=0)
    for v in (.02, .98): t = np.linspace(0, 2 * math.pi, 25)[:-1]; P = np.vstack([f0(t, 0 * t - .012, 0 * t + h * v), f0(np.zeros(1), np.full(1, -r * .78), np.full(1, h * v))]); i = np.arange(24); Y.ekle('ahsap1', P, np.stack([i, (i + 1) % 24, np.full(24, 24), np.full(24, 24)], 1), P, dus=False); Y.dus('ahsap1', P[[*range(0, 24, 3), 24]], np.stack([np.arange(8), (np.arange(8) + 1) % 8, np.full(8, 8)], 1), 'deri')


def sandik(Y, x, y, a=.20, b=.15, h=.14, don=0.0, z=0.0):
    q = math.radians(don); X, W = (math.cos(q), math.sin(q), 0), (-math.sin(q), math.cos(q), 0); f = eksen((x, y, z), X, W, (0, 0, 1)); g = Y.r; tur = g.integers(3); C, H = [], []
    for k in range(3): v = h * (k + .5) / 3; C += [(0, -b / 2, v), (0, b / 2, v)]; H += [(a / 2, .007, h / 6 - .0015)] * 2; C += [(-a / 2, 0, v), (a / 2, 0, v)]; H += [(.007, b / 2, h / 6 - .0015)] * 2
    for k in range(4): C.append((-a / 2 + a * (k + .5) / 4, 0, h + .004)); H.append((a / 8 - .0012, b / 2 + .010, .008))
    blok(Y, f'ahsap{tur}', C, H, f, .0025, (3, 2, 1), arka=True, puruz=.0014, frek=16, oyna=.4)
    blok(Y, 'demir', [(sx * a / 2, sy * b / 2, h / 2) for sx in (-1, 1) for sy in (-1, 1)], [(.011, .011, h / 2)] * 4, f, .002, (1, 1, 1), arka=True, puruz=0, oyna=0)


def odun(Y, x, y, don=0.0, n=5, L=.30, r=.028):
    """İstiflenmiş odun"""
    a = math.radians(don); d, q = np.array([math.cos(a), math.sin(a), 0]), np.array([-math.sin(a), math.cos(a), 0]); g = Y.r
    for k in range(3):
        for i in range(n - k): c = np.array([x, y, r + k * r * 1.72]) + q * (i - (n - k - 1) / 2) * r * 2.05; e = L * (.9 + .2 * g.random()) / 2; s = r * (.82 + .3 * g.random()); direk(Y, c - d * e, c + d * e, s, s, int(g.integers(3)), 9, egri=.002)


def kaya(Y, x, y, s=.10, z=-.02): g = Y.r; D = np.linalg.qr(g.normal(size=(3, 3)))[0]; D[2] = np.abs(D[2]) * [.3, .3, 1]; blok(Y, 'moloz', [(0, 0, 0)], [s * np.array([1, .75, .6]) * (.75 + .5 * g.random(3))], eksen((x, y, z + s * .25), *np.linalg.qr(D.T)[0].T), s * .38, (4, 3, 3), arka=True, puruz=s * .16, frek=3.2 / s * .35, oyna=0)


def ot(Y, x, y, n=26, boy=.10, yay=.05, z=0.0):
    """Ot öbeği: üç basamaklı yapraklar"""
    g = Y.r; a = g.random(n) * 6.283; q = np.abs(g.normal(size=n)) * yay; p = np.stack([x + np.cos(a) * q, y + np.sin(a) * q, np.full(n, z - .004)], 1); L = boy * (.45 + .8 * g.random(n)); b = a + g.normal(size=n) * .9; d = np.stack([np.cos(b), np.sin(b), 0 * b], 1); e = np.stack([-d[:, 1], d[:, 0], 0 * b], 1); y_ = .25 + .6 * g.random(n); V, S = [], []
    for t in (0, .4, .75, 1): w = .0042 * (1 - t * .9) * (.7 + .6 * L / boy); c = p + d * (L * y_ * t * t)[:, None] + np.array([0, 0, 1.]) * (L * (t - y_ * .32 * t ** 3))[:, None]; V += [c - e * w[:, None], c + e * w[:, None]]; S += [np.full(n, t)] * 2
    V = np.stack(V, 1); K = 8; F = np.array([[0, 1, 3, 2], [2, 3, 5, 4], [4, 5, 7, 6]]); Y.ekle('ot', V.reshape(-1, 3), (F[None] + (np.arange(n) * K)[:, None, None]).reshape(-1, 4), V.reshape(-1, 3), np.repeat(g.random(n), K), np.repeat(g.random(n), K), np.stack(S, 1).ravel(), dus=False); Y.dus('ot', V[:, [0, 1, 6]].reshape(-1, 3), np.arange(n * 3).reshape(-1, 3), 'yaprak')


def ot_ser(Y, sec, n, R, boy=(.06, .13)):
    """sec(x, y) → olasılık"""
    g = Y.r; P = (g.random((n * 3, 2)) * 2 - 1) * R; P = P[g.random(len(P)) < sec(P[:, 0], P[:, 1])][:n]
    for x, y in P: ot(Y, x, y, int(14 + 16 * g.random()), boy[0] + (boy[1] - boy[0]) * g.random(), .035 + .03 * g.random())


def cit(Y, p, q, h=.30):
    """Alçak çit: kaba direkler, iki yatay sırık"""
    p, q = np.array([*p, 0.]), np.array([*q, 0.]); L = np.linalg.norm(q - p); n = max(2, round(L / .30) + 1); g = Y.r
    for i in range(n): c = p + (q - p) * i / (n - 1); direk(Y, c - [0, 0, .05], c + [g.normal() * .01, g.normal() * .01, h * (.92 + .16 * g.random())], .017, .014, int(g.integers(3)), 8, sivri=.02)
    for z in (.42, .80): direk(Y, p + [0, 0, h * z], q + [0, 0, h * z * (.94 + .1 * g.random())], .011, .010, int(g.integers(3)), 7, egri=.008)


def kazik(Y, x, y, yon, n=1, L=.42):
    """Dışa eğik sivri savunma kazığı"""
    a = math.radians(yon); direk(Y, (x - math.cos(a) * .05, y - math.sin(a) * .05, -.05), (x + math.cos(a) * L * .72, y + math.sin(a) * L * .72, L * .70), .021, .017, int(Y.r.integers(3)), 9, sivri=.09)
