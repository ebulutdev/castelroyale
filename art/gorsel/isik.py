# Kule İttifakı — dört ortak ışık düzeni. Referans karelerin ışık yönü, kontrastı ve renk ısısı ölçülerek kuruldu.
#
#   import isik
#   isik.kur('yildizli_gece', merkez=(0, 0, 1), yaricap=2.0, taban=0.0)
#   isik.kur('yangin', ates=[(-1.2, 3.0, 0, 2.6), (2.9, 4.0, 0, 2.2)])       ateş yerleri elle: (x, y, z, boy)
#
#   bulutlu_gun     R1   yumuşak, yüksek güneş soldan; açık gri-mavi gök; hafif pus
#   yagmurlu_aksam  R4   kapalı, soğuk mavi; güneş yok, tepeden geniş ışık; kalın sis, yağmur; yüzeyler ıslak
#   yildizli_gece   R6   soğuk ay soldan, sıcak ateş; yıldızlar
#   yangin          R7   is karası gök, iki yanda alev; önden zayıf soğuk dolgu
#
# Sis, yağmur ve yıldız çizimden sonra eklenir (hava): sis oyundaki gibi uzaklıkla üstel artar, gren yapmaz.
import bpy, math
import numpy as np
from mathutils import Vector

UZAK = 200.0          # uzaklık katmanının ölçeği (m)
KOL = 'KI_isik'

# az: ışığın geldiği yön (0 = kameranın arkası, + sağ), yuk: yükseklik (derece)
ISIK = {
    'bulutlu_gun': dict(
        ufuk=(.56, .69, .88), tepe=(.27, .37, .55), bulut=(.88, .96, 1.08), bulut_koyu=(.175, .245, .36), bulut_ol=1.0, gok=1.0, dolgu=1.45,
        gunes=dict(az=-46, yuk=47, guc=4.6, renk=(1, .945, .86), aci=7), sis=dict(renk=(.50, .59, .73), yog=.0085, bas=2),
        poz=.22, islak=0.0, zemin=.16),
    'yagmurlu_aksam': dict(
        ufuk=(.165, .265, .335), tepe=(.070, .122, .172), bulut=(.165, .250, .315), bulut_koyu=(.055, .098, .140), bulut_ol=.75, gok=1.05, dolgu=2.7,
        gunes=dict(az=38, yuk=62, guc=1.5, renk=(.78, .92, 1), aci=40), sis=dict(renk=(.118, .192, .248), yog=.024, bas=3),
        poz=.22, islak=.85, yagmur=1.0, zemin=.55),
    'yildizli_gece': dict(
        ufuk=(.031, .066, .138), tepe=(.0085, .0175, .050), bulut=(.050, .088, .148), bulut_koyu=(.010, .025, .058), bulut_ol=.25, gok=1.0, dolgu=3.2,
        gunes=dict(az=-52, yuk=44, guc=1.9, renk=(.60, .77, 1), aci=1.2), sis=dict(renk=(.028, .054, .107), yog=.0105, bas=4),
        poz=.75, islak=.10, yildiz=9000, ates=1.0, zemin=.30),
    'yangin': dict(
        ufuk=(.050, .041, .034), tepe=(.030, .029, .029), bulut=(.080, .074, .070), bulut_koyu=(.016, .014, .013), bulut_ol=.95, gok=1.0, dolgu=2.6,
        gunes=dict(az=-14, yuk=58, guc=1.15, renk=(.86, .93, 1), aci=30), sis=dict(renk=(.033, .026, .021), yog=.036, bas=2.5),
        poz=.35, islak=0.0, ates=1.35, zemin=.12),
}
_su_an = None


def _temizle():
    k = bpy.data.collections.get(KOL)
    if k:
        for o in list(k.objects): bpy.data.objects.remove(o, do_unlink=True)
        bpy.data.collections.remove(k)
    k = bpy.data.collections.new(KOL); bpy.context.scene.collection.children.link(k)
    return k


def _gok(A):
    """Yüksekliğe göre geçiş + bulut. Kameranın gördüğü (gok) ile aydınlatan (dolgu) ayrı çarpan alır."""
    import malzeme as M
    w = bpy.data.worlds.get('KI_gok') or bpy.data.worlds.new('KI_gok'); w.use_nodes = True; bpy.context.scene.world = w
    b = M.Dugum.__new__(M.Dugum); b.m, b.nt = w, w.node_tree; b.nt.nodes.clear(); b._yer = b._uv = None
    cik = b.n('ShaderNodeOutputWorld'); g = b.n('ShaderNodeBackground'); b.nt.links.new(g.outputs[0], cik.inputs['Surface'])
    d = b.n('ShaderNodeTexCoord').outputs['Generated']; x, y, z = b.xyz(d); zp = b.h('MAXIMUM', z, 0.0)
    c = b.renk(b.h('POWER', b.ara(zp, 0, .62, 0, 1, False), .62), A['ufuk'], A['tepe'])
    p = b.birlestir(b.h('DIVIDE', x, b.topla(zp, .20)), b.h('DIVIDE', y, b.topla(zp, .20)), 0.0)
    n = b.gurultu(p, .85, 9, .58, .5); n2 = b.gurultu(b._esle(p, 1, (4, 2, 0), (0, 0, 0)), .42, 7, .55, .8)
    ol = b.carp(b.ara(n, .40, .66), b.ara(zp, .015, .20), A['bulut_ol'])
    c = b.renk(ol, c, b.renk(b.ara(n2, .38, .60), A['bulut_koyu'], A['bulut']))
    alt = b.ara(z, -.30, -.01)                                  # ufkun altı: toprağın yansıttığı koyu ışık
    c = b.renk(alt, tuple(q * .22 for q in A['ufuk']), c)
    b.koy(g.inputs[0], c); b.koy(g.inputs[1], b.sayi(b.n('ShaderNodeLightPath').outputs['Is Camera Ray'], A['dolgu'], A['gok']))


def _alev_mat(tohum, sicak=1.0):
    """Alev perdesi: UV u −1..1, v 0..1. Isıya göre renk, kenarda saydam"""
    ad = f'KI_alev_{tohum}_{sicak}'
    if ad in bpy.data.materials: return bpy.data.materials[ad]
    import malzeme as M
    b = M.Dugum(ad); b.nt.nodes.remove(b.bs)
    a = b.n('ShaderNodeSeparateXYZ'); b.koy(a.inputs[0], b.n('ShaderNodeUVMap', uv_map='UVMap').outputs[0]); u, v = a.outputs[0], a.outputs[1]
    s1 = b.gurultu(b.birlestir(b.carp(u, .9), b.carp(v, 1.5), tohum * 3.7), 1.5, 3, .5)
    s2 = b.gurultu(b.birlestir(b.carp(u, 1.6), b.carp(v, 2.4), tohum * 5.1), 2.3, 6, .62, 1.1)
    lif = b.gurultu(b.birlestir(b.carp(u, 5.0), b.carp(v, 2.2), tohum * 1.9), 2.0, 6, .60, 1.4)
    x = b.topla(u, b.carp(b.cikar(s1, .5), b.carp(b.h('POWER', v, .8), 1.7)))
    w = b.carp(b.h('POWER', b.kis(b.carp(v, 7.0)), .5), b.h('POWER', b.ters(v), .85), .62)
    f = b.cikar(1.0, b.h('DIVIDE', b.h('ABSOLUTE', x), b.topla(w, .02)))
    f = b.cikar(b.topla(f, b.carp(b.cikar(s2, .52), b.topla(1.1, b.carp(v, 3.0)))), b.carp(v, .55))
    f = b.carp(f, b.ara(v, 0, .06), b.ara(v, 1.0, .82))
    isi = b.ara(f, .05, 1.05, 0, 1, False)
    c = b.renk(b.ara(isi, 0, .28), (.50, .026, .001), (1, .165, .003)); c = b.renk(b.ara(isi, .22, .58), c, (1, .33, .012)); c = b.renk(b.ara(isi, .55, 1.0), c, (1, .56, .075))
    e = b.n('ShaderNodeEmission'); b.koy(e.inputs[0], c); b.koy(e.inputs[1], b.carp(b.topla(.30, b.carp(b.h('POWER', isi, 1.5), 4.6)), b.ara(lif, .32, .62, .25, 1.55), sicak))
    t = b.n('ShaderNodeBsdfTransparent'); q = b.n('ShaderNodeMixShader'); b.koy(q.inputs[0], b.ara(f, .02, .30)); b.nt.links.new(t.outputs[0], q.inputs[1]); b.nt.links.new(e.outputs[0], q.inputs[2])
    b.nt.links.new(q.outputs[0], b.cik.inputs['Surface']); return b.m


def _duman_mat(tohum, renk, ol):
    ad = f'KI_duman_{tohum}_{ol:.2f}'
    if ad in bpy.data.materials: return bpy.data.materials[ad]
    import malzeme as M
    b = M.Dugum(ad); b.nt.nodes.remove(b.bs)
    a = b.n('ShaderNodeSeparateXYZ'); b.koy(a.inputs[0], b.n('ShaderNodeUVMap', uv_map='UVMap').outputs[0]); u, v = a.outputs[0], a.outputs[1]
    n = b.gurultu(b.birlestir(b.carp(u, 1.1), b.carp(v, 1.6), tohum * 2.3), 1.7, 8, .62, .9)
    k = b.cikar(1.0, b.h('DIVIDE', b.h('ABSOLUTE', u), b.topla(.22, b.carp(v, .72))))
    al = b.kis(b.carp(b.ara(b.topla(n, b.carp(k, .42)), .48, .98), b.ara(v, 0, .14), b.ara(v, 1, .45), ol)); al = b.carp(al, b.ara(k, 0, .85), b.ara(b.h('ABSOLUTE', u), .98, .45))
    e = b.n('ShaderNodeEmission'); b.koy(e.inputs[0], b.renk(b.ara(v, 0, .30), tuple(x * 5 + y for x, y in zip(renk, (.10, .030, .006))), b.renk(n, tuple(x * .4 for x in renk), tuple(x * 1.6 for x in renk))))
    t = b.n('ShaderNodeBsdfTransparent'); q = b.n('ShaderNodeMixShader'); b.koy(q.inputs[0], al); b.nt.links.new(t.outputs[0], q.inputs[1]); b.nt.links.new(e.outputs[0], q.inputs[2])
    b.nt.links.new(q.outputs[0], b.cik.inputs['Surface']); return b.m


def _perde(ad, en, boy, kol, yer, mat):
    me = bpy.data.meshes.new(ad); me.from_pydata([(-en / 2, 0, 0), (en / 2, 0, 0), (en / 2, 0, boy), (-en / 2, 0, boy)], [], [(0, 1, 2, 3)])
    me.uv_layers.new(name='UVMap').data.foreach_set('uv', [-1, 0, 1, 0, 1, 1, -1, 1]); me.materials.append(mat)
    o = bpy.data.objects.new(ad, me); kol.objects.link(o); o.location = yer; o['kameraya'] = 1; o['iki_yuz'] = 1
    o.visible_shadow = o.visible_diffuse = False
    return o


def ates(yer, boy, kol, guc=1.0, tohum=1, duman=(.030, .027, .025), duman_ol=.55, koz=26):
    """Alev perdeleri + ışığı + duman + köz. boy: alev yüksekliği (m)"""
    x, y, z = yer; r = np.random.default_rng(tohum)
    for i in range(4):
        k = (1.0, .80, .66, .48)[i]
        _perde(f'alev{tohum}_{i}', boy * 1.05 * k, boy * 1.12 * k, kol, (x + (r.random() - .5) * boy * .42 * (i > 0), y + (i - 1.5) * boy * .07, z - .03 * boy), _alev_mat(tohum * 7 + i))
    if duman_ol: _perde(f'duman{tohum}', boy * 2.6, boy * 3.6, kol, (x, y + boy * .3, z + boy * .45), _duman_mat(tohum, duman, duman_ol))
    for h, p in ((.32, .62), (.85, .38)):
        l = bpy.data.lights.new('ates', 'POINT'); l.energy = 95 * guc * p * boy ** 2; l.color = (1, .43, .13); l.shadow_soft_size = boy * .24
        o = bpy.data.objects.new('ates', l); kol.objects.link(o); o.location = (x, y, z + boy * h); o.visible_camera = False; o.visible_glossy = False
    if koz:
        V, F = [], []
        for _ in range(int(koz * max(1, boy))):
            c = np.array([x + r.normal() * boy * .55, y + r.normal() * boy * .5, z + r.random() ** .8 * boy * 2.3]); s = .0045 * (.5 + r.random()) * boy ** .35; n = len(V)
            V += [tuple(c + np.array(q) * s) for q in ((-1, 0, 0), (0, -1, 0), (1, 0, 0), (0, 1, 0), (.6, .3, 2.2), (0, 0, -1))]
            F += [(n + a, n + b, n + e) for a, b, e in ((0, 1, 4), (1, 2, 4), (2, 3, 4), (3, 0, 4), (1, 0, 5), (2, 1, 5), (3, 2, 5), (0, 3, 5))]
        me = bpy.data.meshes.new('koz'); me.from_pydata(V, [], F); m = bpy.data.materials.get('KI_koz')
        if not m:
            m = bpy.data.materials.new('KI_koz'); m.use_nodes = True; b = m.node_tree.nodes['Principled BSDF']; b.inputs['Base Color'].default_value = (0, 0, 0, 1); b.inputs['Emission Color'].default_value = (1, .30, .05, 1); b.inputs['Emission Strength'].default_value = 14
        me.materials.append(m); o = bpy.data.objects.new('koz', me); kol.objects.link(o); o.visible_shadow = o.visible_diffuse = False


def kur(ad, merkez=(0, 0, 1), yaricap=2.0, taban=None, ates_yeri=None, yon=0.0):
    """Eski düzeni siler, adı verileni kurar. yon: sahnenin önü kameraya göre dönükse derece. taban: verilirse o yükseklikte çamur zemin serer"""
    global _su_an
    if ad not in ISIK: raise ValueError(f'bilinmeyen ışık: {ad} (var olanlar: {", ".join(ISIK)})')
    A = ISIK[ad]; _su_an = ad; kol = _temizle(); _gok(A); m = Vector(merkez); R = yaricap
    G = A['gunes']; a, e = math.radians(G['az'] + yon), math.radians(G['yuk'])
    d = Vector((math.sin(a) * math.cos(e), -math.cos(a) * math.cos(e), math.sin(e)))
    l = bpy.data.lights.new('gunes', 'SUN'); l.energy = G['guc'] * math.pi / 3; l.color = G['renk']; l.angle = math.radians(G['aci'])
    o = bpy.data.objects.new('gunes', l); kol.objects.link(o); o.rotation_euler = d.to_track_quat('Z', 'Y').to_euler()
    if A.get('ates'):
        yer = ates_yeri or [(m.x - R * 1.7, m.y + R * 1.5, taban or 0, R * (.9 if ad == 'yangin' else .45)), (m.x + R * 1.9, m.y + R * 1.1, taban or 0, R * (.8 if ad == 'yangin' else .4))]
        for i, (x, y, z, b) in enumerate(yer): ates((x, y, z), b, kol, A['ates'], i + 1, duman=tuple(q * .8 for q in A['ufuk']), duman_ol=.75 if ad == 'yangin' else .30)
    if taban is not None:
        import malzeme as M, ag
        o, _ = ag.yuzey('KI_zemin', lambda u, v: (m.x + math.sinh((u * 2 - 1) * 7) * R * .25, m.y + math.sinh((v * 2 - 1) * 7) * R * .25, taban), 90, 90, kol); M.giydir(o, 'camur', renk=(.150, .108, .070), islak=A['zemin'], su=(-99, -98))
    import onizle; onizle.gorunum(A['poz'])
    return kol


def kameraya_don(kam):
    k = bpy.data.collections.get(KOL)
    for o in (k.objects if k else ()):
        if o.get('kameraya'):
            d = kam.matrix_world.translation - o.location; o.rotation_euler = (0, 0, math.atan2(d.x, -d.y))


def hava(a, uz, kam):
    """Çizilmiş kareye (doğrusal renk) sis, yıldız, yağmur ekler. uz: 0..1 (× UZAK metre), gökyüzü 1"""
    if _su_an is None: return a
    A = ISIK[_su_an]; h, w = uz.shape; gok = uz > .999; r = np.random.default_rng(5)
    S = A['sis']; d = np.maximum(uz * UZAK - S['bas'], 0); f = ((1 - np.exp(-d * S['yog'])) * np.clip((1 - uz) / .5, 0, 1))[..., None]
    a = a * (1 - f) + np.array(S['renk'], np.float32) * f * A['gok']
    if A.get('yildiz'):
        n = A['yildiz']; D = r.normal(size=(n, 3)); D /= np.linalg.norm(D, axis=1)[:, None]; D[:, 2] = np.abs(D[:, 2])
        M = np.array(kam.matrix_world.to_3x3()); c = D @ M; iyi = c[:, 2] < -.05
        odak = kam.data.lens / kam.data.sensor_width * w; px = w / 2 + c[:, 0] / -c[:, 2] * odak; py = h / 2 - c[:, 1] / -c[:, 2] * odak
        g = (r.random(n) ** 9 * .85 + .035) * np.clip(D[:, 2] * 5, 0, 1); ol = w / 1920
        for i in np.flatnonzero(iyi & (px > 3) & (px < w - 4) & (py > 3) & (py < h - 4)):
            X, Y = int(px[i]), int(py[i])
            if not gok[Y - 2:Y + 3, X - 2:X + 3].all(): continue
            yy, xx = np.mgrid[Y - 2:Y + 3, X - 2:X + 3]; q = np.exp(-((xx - px[i]) ** 2 + (yy - py[i]) ** 2) / (2 * (.62 * max(ol, .7)) ** 2)) * g[i]
            a[Y - 2:Y + 3, X - 2:X + 3] += q[..., None] * np.array([.80, .90, 1.0]) * 1.5
    if A.get('yagmur'):
        k = np.zeros((h, w), np.float32); ol = h / 1080
        for n, boy, g in ((520, 26, .11), (170, 58, .19), (40, 125, .25)):                     # uzak → yakın
            for _ in range(int(n * A['yagmur'])):
                X, Y, L = int(r.integers(2, w - 3)), int(r.integers(0, h)), int(boy * ol * (.6 + .8 * r.random())); t = np.arange(L)
                yy = Y + t; ic = yy < h; xf = np.clip(X - t * .045, 0, w - 3); xx = xf.astype(int); kes = xf - xx; en = .35 if boy > 50 else 0; p = np.sin(np.pi * t / max(L, 1)) * g * (.4 + .6 * r.random())
                k[yy[ic], xx[ic]] += (p * (1 - kes + en))[ic]; k[yy[ic], xx[ic] + 1] += (p * (kes + en))[ic]
        a = a + (k[..., None] * np.array([.42, .60, .70]) * .62)
    return a.astype(np.float32)
