# Kule İttifakı — ortak PBR malzeme kütüphanesi (Blender, Cycles). Doku dosyası yoktur: hepsi düğümle üretilir.
#
#   import malzeme as M                       (art/gorsel klasörü sys.path'te olmalı)
#   M.giydir(nesne, 'celik', asinma=0.4)      nesneye ölçü katmanlarını yazar, malzemeyi kurar ve atar
#   M.malzeme('deri', renk=(.2, .08, .03))    yalnız malzeme (aynı ayar ikinci kez istenirse aynısı döner)
#
# Ortak değiştirgeler (0..1): kir · asinma · islak · kan (kan_kuru: 0 taze, 1 kurumuş). Ayrıca renk (doğrusal RGB) ve tohum.
# kan_ozn='ad': kanı köşe özniteliği (0..1) kadar, yalnız o yerlerde gösterir (boyundan akan kan gibi).
# M.OLCEK: modeldeki 1 m kaç gerçek metre (oyunda asker 1,0 m ≈ gerçekte 1,75 m → OLCEK = 1.75). Desen boyları gerçektir.
#
# Desen iki kaynaktan okunur ki birleştirilen, taşınan ya da pişirilen ağda yerinden kaymasın:
#   'yer'   (köşe özniteliği, m): üç boyutlu desenler (damar, leke, kir)      'metre' (UV katmanı, m): örgü, dikiş, derz, kiremit
import bpy, json, math, zlib
import numpy as np

OLCEK = 1.0
AO_ORNEK, PAH_ORNEK = 6, 4

RENK = {          # varsayılan renkler (doğrusal)
    'celik': (.60, .61, .63), 'celik_dovme': (.30, .295, .29), 'zincir': (.33, .335, .345), 'deri': (.125, .052, .021), 'kapitone': (.34, .265, .165),
    'yun': (.17, .018, .016), 'ten': (.47, .275, .19), 'kemik': (.60, .49, .325), 'ahsap': (.19, .112, .057), 'kesme_tas': (.27, .25, .218),
    'moloz_tas': (.215, .20, .178), 'arduvaz': (.070, .080, .097), 'camur': (.078, .053, .033), 'kan': (.15, .0045, .003),
    'boya': (.035, .07, .28), 'pirinc': (.62, .40, .13), 'demir': (.075, .072, .070),
}


# ================================================================ düğüm kurucu
class Dugum:
    def __init__(s, ad):
        s.m = bpy.data.materials.new(ad)
        s.m.use_nodes = True
        s.nt = s.m.node_tree
        s.nt.nodes.clear()
        s.cik = s.n('ShaderNodeOutputMaterial')
        s.bs = s.n('ShaderNodeBsdfPrincipled')
        s.nt.links.new(s.bs.outputs[0], s.cik.inputs['Surface'])
        s._yer = s._uv = None

    def n(s, tip, **ozellik):
        d = s.nt.nodes.new(tip)
        for k, v in ozellik.items():
            setattr(d, k, v)
        return d

    def koy(s, giris, v):
        if v is None:
            return
        if isinstance(v, bpy.types.NodeSocket):
            s.nt.links.new(v, giris)
        else:
            if hasattr(v, '__len__') and hasattr(giris.default_value, '__len__') and len(giris.default_value) == 4 and len(v) == 3:
                v = (*v, 1.0)
            giris.default_value = v

    def bsdf(s, ad, v):
        s.koy(s.bs.inputs[ad], v)

    # --- koordinat
    def yer(s, olcek=(1, 1, 1), kay=(0, 0, 0), don=(0, 0, 0)):
        if s._yer is None:
            s._yer = s.n('ShaderNodeAttribute', attribute_name='yer').outputs['Vector']
        return s._esle(s._yer, olcek, kay, don)

    def _esle(s, v, olcek, kay, don):
        o = (olcek,) * 3 if not hasattr(olcek, '__len__') else olcek
        mp = s.n('ShaderNodeMapping')
        s.koy(mp.inputs['Vector'], v)
        mp.inputs['Scale'].default_value = o
        mp.inputs['Location'].default_value = kay
        mp.inputs['Rotation'].default_value = don
        return mp.outputs[0]

    def uv(s):
        if s._uv is None:
            u = s.n('ShaderNodeUVMap', uv_map='metre')
            a = s.n('ShaderNodeSeparateXYZ')
            s.koy(a.inputs[0], u.outputs[0])
            s._uv = (a.outputs[0], a.outputs[1])
        return s._uv

    def xyz(s, v):
        a = s.n('ShaderNodeSeparateXYZ'); s.koy(a.inputs[0], v)
        return a.outputs[0], a.outputs[1], a.outputs[2]

    def birlestir(s, x, y, z=0.0):
        a = s.n('ShaderNodeCombineXYZ')
        for g, v in zip(a.inputs, (x, y, z)): s.koy(g, v)
        return a.outputs[0]

    # --- hesap
    def h(s, op, a, b=None, c=None):
        d = s.n('ShaderNodeMath', operation=op)
        for g, v in zip(d.inputs, (a, b, c)): s.koy(g, v)
        return d.outputs[0]

    def topla(s, a, b): return s.h('ADD', a, b)
    def cikar(s, a, b): return s.h('SUBTRACT', a, b)
    def carp(s, a, b, *r):
        x = s.h('MULTIPLY', a, b)
        for q in r: x = s.h('MULTIPLY', x, q)
        return x
    def en(s, a, b, *r):
        x = s.h('MAXIMUM', a, b)
        for q in r: x = s.h('MAXIMUM', x, q)
        return x
    def ters(s, a): return s.h('SUBTRACT', 1.0, a)
    def kis(s, a): return s.h('MINIMUM', s.h('MAXIMUM', a, 0.0), 1.0)

    def ara(s, v, a, b, c=0.0, d=1.0, yumusak=True):
        q = s.n('ShaderNodeMapRange', interpolation_type='SMOOTHSTEP' if yumusak else 'LINEAR', clamp=True)
        for k, x in (('Value', v), ('From Min', a), ('From Max', b), ('To Min', c), ('To Max', d)): s.koy(q.inputs[k], x)
        return q.outputs[0]

    def renk(s, t, a, b, kip='MIX'):
        q = s.n('ShaderNodeMix', data_type='RGBA', blend_type=kip, clamp_factor=True)
        g = {i.identifier: i for i in q.inputs}
        s.koy(g['Factor_Float'], t); s.koy(g['A_Color'], a); s.koy(g['B_Color'], b)
        return next(o for o in q.outputs if o.identifier == 'Result_Color')

    def sayi(s, t, a, b):
        q = s.n('ShaderNodeMix', data_type='FLOAT', clamp_factor=True)
        g = {i.identifier: i for i in q.inputs}
        s.koy(g['Factor_Float'], t); s.koy(g['A_Float'], a); s.koy(g['B_Float'], b)
        return next(o for o in q.outputs if o.identifier == 'Result_Float')

    def acik(s, renk, k):
        """Rengi k ile çarp (k sayı ya da soket)"""
        v = s.n('ShaderNodeVectorMath', operation='SCALE')
        s.koy(v.inputs[0], renk[:3] if isinstance(renk, tuple) else renk); s.koy(v.inputs['Scale'], k)
        return v.outputs[0]

    # --- desen
    def gurultu(s, v, olcek, detay=4.0, pur=.55, boz=0.0):
        q = s.n('ShaderNodeTexNoise')
        s.koy(q.inputs['Vector'], v)
        for k, x in (('Scale', olcek), ('Detail', detay), ('Roughness', pur), ('Distortion', boz)): s.koy(q.inputs[k], x)
        return q.outputs[0]

    def hucre(s, v, olcek, tur='F1', cik='Distance', rast=1.0):
        q = s.n('ShaderNodeTexVoronoi', feature=tur)
        s.koy(q.inputs['Vector'], v); q.inputs['Scale'].default_value = olcek; q.inputs['Randomness'].default_value = rast
        return q.outputs[cik]

    def rast(s, a, b=0.0, c=0.0):
        """Hücre numarasından 0..1 rastgele sayı"""
        q = s.n('ShaderNodeTexWhiteNoise', noise_dimensions='3D')
        s.koy(q.inputs['Vector'], s.birlestir(a, b, c))
        return q.outputs['Value']

    def tugla(s, u, v, en, boy, kay=.5):
        """Kaydırmalı sıra: (hücre içi x 0..1, hücre içi y 0..1, sütun no, sıra no)"""
        y = s.h('DIVIDE', v, boy); sira = s.h('FLOOR', y)
        x = s.topla(s.h('DIVIDE', u, en), s.carp(s.h('FLOORED_MODULO', sira, 2.0), kay)); sut = s.h('FLOOR', x)
        return s.cikar(x, sut), s.cikar(y, sira), sut, sira

    def kabart(s, yuk, mesafe, guc=1.0, taban=None):
        q = s.n('ShaderNodeBump')
        s.koy(q.inputs['Strength'], guc); s.koy(q.inputs['Distance'], mesafe / OLCEK); s.koy(q.inputs['Height'], yuk)
        if taban is not None: s.koy(q.inputs['Normal'], taban)
        return q.outputs[0]


# ================================================================ ortak katman: aşınma → kir → ıslaklık → kan
def _bitir(b, renk, metal, puruz, normal, o, asin, gozenek=1.0, pah=.004, asin_puruz=None, asin_metal=None, film=1.0):
    """asin: aşınan yerin rengi · gozenek: ıslanınca ne kadar koyulaşır (metal 0, kumaş 1) · pah: kenar aşınmasının eni (m)
    film: yüzeyde su tabakası (zırh 1, kumaş .1: kumaş parlamaz, koyulaşır)"""
    g = b.yer()
    t = o['tohum'] * 7.31
    buyuk = b.gurultu(b.yer(1, (t, 0, 0)), 5.0, 5, .62)
    ao = b.n('ShaderNodeAmbientOcclusion', samples=AO_ORNEK)
    ao.inputs['Distance'].default_value = .05 / OLCEK
    ao = ao.outputs['AO']
    cukur = b.ara(ao, .35, .95, 1, 0)
    if o['asinma'] > 0:
        pn = b.n('ShaderNodeBevel', samples=PAH_ORNEK); pn.inputs['Radius'].default_value = pah / OLCEK
        gm = b.n('ShaderNodeNewGeometry')
        nk = b.n('ShaderNodeVectorMath', operation='DOT_PRODUCT'); b.koy(nk.inputs[0], pn.outputs[0]); b.koy(nk.inputs[1], gm.outputs['Normal'])
        kenar = b.carp(b.ara(nk.outputs['Value'], .995, .90, 0, 1), b.ara(ao, .55, .85))
        parca = b.gurultu(g, 38, 5, .65)
        # Kenarda kesintili, düz yerde seyrek leke
        mas = b.kis(b.topla(b.carp(kenar, b.ara(parca, .34, .56), 1.25), b.carp(b.ara(b.gurultu(g, 24, 7, .74), .66 - .11 * o['asinma'], .78 - .08 * o['asinma']), .42)))
        mas = b.carp(mas, min(1.0, .25 + o['asinma']))
        renk = b.renk(mas, renk, asin)
        if asin_puruz is not None: puruz = b.sayi(mas, puruz, asin_puruz)
        if asin_metal is not None: metal = b.sayi(mas, metal, asin_metal)
    if o['kir'] > 0:
        k = o['kir']
        z = b.xyz(g)[2]
        mas = b.kis(b.topla(b.carp(cukur, .55 + .9 * k), b.carp(b.ara(buyuk, .66 - .34 * k, .86 - .22 * k), .85)))
        mas = b.carp(mas, b.ara(b.gurultu(g, 60, 4, .7), .22, .60, .45, 1), min(1.0, .35 + .85 * k))
        renk = b.renk(mas, renk, b.renk(buyuk, (.050, .036, .024), (.125, .092, .060)))
        metal = b.sayi(mas, metal, 0.0)
        puruz = b.sayi(mas, puruz, .88)
    kaplama = None
    if o['islak'] > 0:
        w = o['islak']
        akis = b.gurultu(b.yer((9, 9, 1.6), (t, 1, 2)), 2.2, 4, .6)
        mas = b.kis(b.topla(b.ara(akis, .62 - .5 * w, .80 - .5 * w), b.carp(cukur, w)))
        renk = b.acik(renk, b.sayi(b.carp(mas, w), 1.0, 1 - .60 * gozenek))
        puruz = b.sayi(b.carp(mas, w), puruz, .13 * film + .60 * (1 - film))
        damla = b.hucre(b.yer(), 210, 'SMOOTH_F1')
        kaplama = b.carp(mas, .75 * w * film)
        kn = b.kabart(b.ara(damla, .10, .34, 1, 0), .0012, .55, normal)
        b.bsdf('Coat Weight', kaplama); b.bsdf('Coat Roughness', .06); b.bsdf('Coat Normal', kn)
    if o['kan'] > 0:
        k = o['kan']; kuru = o['kan_kuru']
        lek = b.gurultu(b.yer(1, (t + 3, 5, 1)), 7.5, 7, .68, .35)
        akan = b.gurultu(b.yer((34, 34, 2.4), (t, 9, 4)), 1.0, 3, .5)
        serp = b.hucre(b.yer(1, (t, 2, 7)), 62)
        serpb = b.ara(b.gurultu(g, 6, 2), .60 - .18 * k, .66 - .18 * k)
        mas = b.en(b.ara(lek, .665 - .25 * k, .69 - .25 * k), b.carp(b.ara(akan, .66 - .14 * k, .70 - .14 * k), b.ara(lek, .54 - .22 * k, .60 - .22 * k)),
                   b.carp(b.ara(serp, .20, .26, 1, 0), serpb))
        taze, eski = RENK['kan'], (.034, .0065, .0042)
        kr = tuple(taze[i] * (1 - kuru) + eski[i] * kuru for i in range(3))
        if o.get('kan_ozn'):
            oz = b.n('ShaderNodeAttribute', attribute_name=o['kan_ozn']).outputs['Fac']
            mas = b.en(b.carp(mas, b.ara(oz, .02, .30)), b.ara(b.topla(oz, b.carp(b.cikar(lek, .5), 1.3)), .52, .60))
        renk = b.renk(b.carp(mas, .96), renk, b.renk(b.ara(lek, .45, .62), b.acik(kr, .85), b.acik(kr, .38)))
        metal = b.sayi(mas, metal, 0.0)
        puruz = b.sayi(mas, puruz, .24 + .40 * kuru)
        dz = b.n('ShaderNodeNewGeometry').outputs['Normal']
        nv = b.n('ShaderNodeMix', data_type='VECTOR'); q = {i.identifier: i for i in nv.inputs}
        b.koy(q['Factor_Float'], b.carp(mas, .62 * (1 - .5 * kuru))); b.koy(q['A_Vector'], normal); b.koy(q['B_Vector'], dz)
        normal = next(i for i in nv.outputs if i.identifier == 'Result_Vector')
        normal = b.kabart(b.carp(mas, b.sayi(lek, .55, 1.0)), .00035, .5, normal)
    b.bsdf('Base Color', renk); b.bsdf('Metallic', metal); b.bsdf('Roughness', b.kis(puruz)); b.bsdf('Normal', normal)


# ================================================================ malzemeler
def _celik(b, r, o):
    """Cilalı zırh plakası: çekiç dalgası, ince çizik, parmak lekesi"""
    dalga = b.gurultu(b.yer(), 17, 2, .4)
    ciz = b.en(b.ara(b.gurultu(b.yer((3, 260, 60), don=(0, 0, .5)), 1.0, 3, .7), .66, .74), b.ara(b.gurultu(b.yer((240, 4, 90), don=(.4, .3, 0)), 1.0, 3, .7), .68, .76))
    leke = b.gurultu(b.yer(), 9, 6, .65)
    pr = b.topla(b.sayi(leke, .13, .36), b.carp(ciz, .16))
    pas = b.carp(b.ara(b.gurultu(b.yer(), 26, 7, .72), .62, .74), .25 + .4 * o['kir'])
    c = b.renk(b.carp(leke, .55), r, tuple(x * .62 for x in r))
    c = b.renk(pas, c, (.17, .075, .030))
    nr = b.kabart(b.topla(b.carp(dalga, 1.0), b.carp(ciz, -.05)), .0045, .55)
    if o.get('altin_ozn'):                                                                   # kakma altın: köşe payı (0..1), hafif kabarık
        al = b.n('ShaderNodeAttribute', attribute_name=o['altin_ozn']).outputs['Fac']; am = b.ara(al, .40, .60); c = b.renk(am, c, b.renk(leke, (.66, .43, .14), (.40, .24, .070))); nr = b.kabart(am, .0012, .9, nr)
    b.bsdf('Anisotropic', .25)
    _bitir(b, c, b.sayi(pas, 1.0, .25), b.sayi(pas, pr, .75), nr, o, (.78, .78, .79), 0, .003, .16, 1.0)


def _celik_dovme(b, r, o):
    """Dövülmüş koyu demir: çekiç izleri, tufal, çukurlarda pas"""
    cekic = b.hucre(b.yer(), 34, 'SMOOTH_F1')
    ince = b.gurultu(b.yer(), 120, 6, .7)
    p1 = b.gurultu(b.yer(), 7.5, 8, .70, .3)
    pas = b.kis(b.topla(b.carp(b.ara(p1, .44, .60), .92), b.carp(b.ara(ince, .60, .75), .35)))
    pc = b.renk(b.gurultu(b.yer(), 44, 5, .7), (.060, .021, .009), (.235, .085, .024))
    c = b.renk(b.ara(ince, .3, .7), tuple(x * .55 for x in r), r)
    c = b.renk(pas, c, pc)
    nr = b.kabart(b.topla(b.carp(cekic, .75), b.carp(ince, b.sayi(pas, .05, .30))), .0055, .8)
    _bitir(b, c, b.sayi(pas, 1.0, .08), b.sayi(pas, b.sayi(ince, .32, .52), .86), nr, o, (.52, .51, .50), .25, .004, .28, 1.0)


def _zincir(b, r, o):
    """4'lü örgü zincir: iki kafes üst üste, halkalar ters yöne yatık; aralık karanlık"""
    u, v = b.uv()
    adim = .0092
    bur = b.gurultu(b.yer(), 20, 3)
    yuk, var = None, None
    for i, (ka, yat) in enumerate(((0.0, 1), (.5, -1))):
        x, y = b.topla(b.h('DIVIDE', u, adim), ka), b.topla(b.h('DIVIDE', v, adim * .94), ka)
        fx, fy = b.cikar(b.h('FRACT', x), .5), b.cikar(b.h('FRACT', y), .5)
        rr = b.h('SQRT', b.topla(b.carp(fx, fx), b.carp(fy, fy)))
        d = b.h('DIVIDE', b.cikar(rr, .365), .122)
        ic = b.cikar(1.0, b.carp(d, d))
        hb = b.h('SQRT', b.h('MAXIMUM', ic, 0.0))
        hh = b.topla(b.topla(b.carp(hb, .42), b.carp(fy, .95 * yat)), .5)
        hh = b.carp(hh, b.ara(ic, 0, .06, 0, 1, False))
        ton = b.rast(b.h('FLOOR', x), b.h('FLOOR', y), i)
        if yuk is None: yuk, var = hh, ton
        else:
            ust = b.h('GREATER_THAN', hh, yuk)
            var = b.sayi(ust, var, ton); yuk = b.h('MAXIMUM', yuk, hh)
    dolu = b.ara(yuk, .02, .16)
    pas = b.carp(b.ara(b.topla(b.gurultu(b.yer(), 11, 6, .7), b.carp(var, .12)), .56, .74), .30 + .55 * o['kir'])
    c = b.renk(var, tuple(x * .62 for x in r), tuple(x * 1.28 for x in r))
    c = b.renk(pas, c, (.150, .062, .024))
    c = b.renk(b.carp(b.ara(yuk, .1, .8), dolu), (.006, .005, .005), c)
    nr = b.kabart(yuk, adim * .62, 1.0)
    _bitir(b, c, b.carp(dolu, b.sayi(pas, 1.0, .4)), b.sayi(pas, b.sayi(bur, .24, .42), .72), nr, o, (.62, .62, .64), .1, .004, .22, 1.0)


def _deri(b, r, o):
    """İşlenmiş deri: ince tane, kırışık, renk dalgası; aşınınca açık taba"""
    tane = b.hucre(b.yer(), 420, 'DISTANCE_TO_EDGE'); iri = b.hucre(b.yer((1, 1.5, 1)), 150, 'DISTANCE_TO_EDGE')
    kir = b.gurultu(b.yer((1, 1, 1.8)), 26, 3, .5, .45)
    burus = b.carp(b.ara(b.h('ABSOLUTE', b.cikar(kir, .5)), 0, .020, 1, 0), b.ara(b.gurultu(b.yer(kay=(2, 8, 0)), 8, 3), .46, .64))
    buyuk = b.gurultu(b.yer(), 6, 6, .62)
    c = b.renk(buyuk, tuple(x * .45 for x in r), tuple(x * 1.75 for x in r))
    c = b.renk(b.carp(burus, .55), c, tuple(x * .30 for x in r))
    nr = b.kabart(b.topla(b.topla(b.carp(b.ara(tane, 0, .25), .16), b.carp(b.ara(iri, 0, .22), .22)), b.carp(burus, -.75)), .0016, .85)
    b.bsdf('Specular IOR Level', .42)
    _bitir(b, c, 0.0, b.sayi(buyuk, .40, .62), nr, o, tuple(min(1, x * 3.1 + .035) for x in r), .8, .005, .74)


def _dokuma(b, u, v, iplik):
    """Bez ayağı dokuma yüksekliği (0..1)"""
    x, y = b.h('DIVIDE', u, iplik), b.h('DIVIDE', v, iplik)
    a = b.h('ABSOLUTE', b.h('SINE', b.carp(x, math.pi))); c = b.h('ABSOLUTE', b.h('SINE', b.carp(y, math.pi)))
    sat = b.h('FLOORED_MODULO', b.topla(b.h('FLOOR', x), b.h('FLOOR', y)), 2.0)
    return b.sayi(sat, a, c)


def _kapitone(b, r, o):
    """Kapitone zırh: baklava dikişli, dolgulu kalın keten"""
    u, v = b.uv()
    bur = b.gurultu(b.yer(), 9, 4, .6)
    ku, kv = b.topla(u, b.carp(b.cikar(bur, .5), .010)), b.topla(v, b.carp(b.cikar(b.gurultu(b.yer(kay=(3, 1, 2)), 9, 4, .6), .5), .010))
    p, q = b.h('DIVIDE', b.topla(ku, b.carp(kv, .62)), .058), b.h('DIVIDE', b.cikar(ku, b.carp(kv, .62)), .058)
    fp, fq = b.h('ABSOLUTE', b.cikar(b.h('FRACT', p), .5)), b.h('ABSOLUTE', b.cikar(b.h('FRACT', q), .5))   # 0 orta, .5 dikiş
    ds = b.h('MINIMUM', b.cikar(.5, fp), b.cikar(.5, fq))
    sis = b.h('POWER', b.kis(b.carp(b.h('COSINE', b.carp(fp, math.pi)), b.h('COSINE', b.carp(fq, math.pi)))), .40)
    dikis = b.ara(ds, .012, .034, 1, 0)
    ip = b.carp(dikis, b.ara(b.h('SINE', b.carp(b.topla(p, q), math.pi * 13)), -.2, .3))
    dok = _dokuma(b, u, v, .0019)
    burus = b.gurultu(b.yer((1, 1, .6)), 30, 5, .62, .6)
    ton = b.rast(b.h('FLOOR', p), b.h('FLOOR', q))
    c = b.renk(b.gurultu(b.yer(), 5, 6, .65), tuple(x * .58 for x in r), tuple(min(1, x * 1.35) for x in r))
    c = b.renk(b.carp(ton, .22), c, tuple(x * .7 for x in r))
    c = b.renk(b.carp(b.ters(dok), .32), c, tuple(x * .35 for x in r))
    c = b.renk(b.carp(dikis, .72), c, tuple(x * .22 for x in r)); c = b.renk(ip, c, tuple(min(1, x * 1.6) for x in r))
    nr = b.kabart(b.topla(b.topla(sis, b.carp(burus, .16)), b.carp(ip, .10)), .0135, .95)
    nr = b.kabart(dok, .0007, .55, nr)
    b.bsdf('Sheen Weight', .25); b.bsdf('Sheen Roughness', .5); b.bsdf('Specular IOR Level', .2)
    _bitir(b, c, 0.0, .92, nr, o, tuple(min(1, x * 1.9 + .05) for x in r), 1.0, .006, film=.12)


def _yun(b, r, o):
    """Yün pelerin: çapraz dokuma, tüy, solma"""
    u, v = b.uv()
    ip = .0030
    capraz = b.h('ABSOLUTE', b.h('SINE', b.carp(b.h('DIVIDE', b.topla(u, v), ip), math.pi)))
    tel = b.h('ABSOLUTE', b.h('SINE', b.carp(b.h('DIVIDE', b.cikar(u, b.carp(v, .35)), ip * .5), math.pi)))
    tuy = b.gurultu(b.yer((1, 1, 1)), 520, 3, .8, 1.5); topak = b.gurultu(b.yer(), 95, 5, .75)
    dok = b.topla(b.carp(capraz, .62), b.carp(tel, .22))
    sol = b.gurultu(b.yer((1, 1, .5)), 3.6, 6, .62)
    if o.get('renk_ozn'):                                                                    # köşe rengi: arma, kenar şeridi
        oz = b.n('ShaderNodeAttribute', attribute_name=o['renk_ozn']).outputs['Color']; c = b.renk(sol, b.acik(oz, .55), b.acik(oz, 1.45)); c = b.renk(b.carp(b.ters(dok), .50), c, b.acik(oz, .28)); c = b.renk(b.carp(b.ara(topak, .52, .75), .38), c, b.acik(oz, 1.8))
    else:
        c = b.renk(sol, tuple(x * .55 for x in r), tuple(min(1, x * 1.45 + .008) for x in r)); c = b.renk(b.carp(b.ters(dok), .50), c, tuple(x * .28 for x in r)); c = b.renk(b.carp(b.ara(topak, .52, .75), .38), c, tuple(min(1, x * 1.7 + .025) for x in r))
    al = None
    if o.get('altin_ozn'):                                                                   # sırma işleme: payı köşeden, kenarı burada keskinleşir
        al = b.ara(b.n('ShaderNodeAttribute', attribute_name=o['altin_ozn']).outputs['Fac'], .42, .58); at = b.renk(sol, (.36, .22, .055), (.60, .40, .12)); at = b.renk(b.carp(b.ters(dok), .45), at, (.16, .085, .020)); c = b.renk(al, c, at)
    nr = b.kabart(b.topla(b.topla(dok, b.carp(tuy, .45)), b.carp(topak, .7)), .0014, .9)
    if al is not None: nr = b.kabart(al, .0014, .8, nr)
    b.bsdf('Sheen Weight', .20); b.bsdf('Sheen Roughness', .42); b.bsdf('Sheen Tint', tuple(min(1, x * 2.5 + .10) for x in r)); b.bsdf('Specular IOR Level', .15)
    _bitir(b, c, 0.0, .96, nr, o, tuple(min(1, x * 1.8 + .035) for x in r), 1.0, .008, film=.08)


def _ten(b, r, o):
    """Ten: gözenek, kılcal kızarıklık, güneş lekesi, yüzey altı saçılım"""
    goz = b.hucre(b.yer(), 620); cizgi = b.hucre(b.yer((1, 1, 1.7)), 210, 'DISTANCE_TO_EDGE')
    kiz = b.gurultu(b.yer(), 14, 5, .6); benek = b.ara(b.gurultu(b.yer(kay=(7, 1, 0)), 150, 3, .6), .66, .76)
    if o.get('renk_ozn'):                                                                    # köşe rengi: dudak, yanak, sakal gölgesi … modelden
        oz = b.n('ShaderNodeAttribute', attribute_name=o['renk_ozn']).outputs['Color']; c = b.renk(b.carp(b.ara(kiz, .35, .7), .5), oz, b.renk(1.0, oz, (.95, .80, .74), 'MULTIPLY')); c = b.renk(b.carp(benek, .30), c, b.acik(oz, .5))
    else:
        c = b.renk(b.ara(kiz, .35, .7), r, (r[0] * .95, r[1] * .80, r[2] * .74)); c = b.renk(b.carp(benek, .35), c, tuple(x * .45 for x in r))
    nr = b.kabart(b.topla(b.carp(b.ara(goz, 0, .35), .55), b.carp(b.ara(cizgi, 0, .12), .50)), .00055, .8)
    b.bsdf('Subsurface Weight', .22); b.bsdf('Subsurface Radius', (1, .32, .16)); b.bsdf('Subsurface Scale', .0045 / OLCEK); b.bsdf('Specular IOR Level', .38)
    _bitir(b, c, 0.0, b.sayi(kiz, .40, .56), nr, o, tuple(min(1, x * 1.12) for x in r), .25, .004)


def _kemik(b, r, o):
    """Eski kemik: boyuna lif, gözenek, çatlak, toprağın boyadığı çukurlar"""
    lif = b.gurultu(b.yer((60, 60, 6)), 1.0, 5, .6); goz = b.hucre(b.yer(), 330)
    goz = b.carp(b.ara(goz, .10, .26, 1, 0), b.ara(b.gurultu(b.yer(), 16, 3), .50, .62))
    cat = b.ara(b.h('ABSOLUTE', b.cikar(b.gurultu(b.yer((1, 1, .30)), 24, 4, .6, .5), .5)), 0, .0075, 1, 0); cat = b.carp(cat, b.ara(b.gurultu(b.yer(), 7, 3), .52, .64))
    boya = b.gurultu(b.yer(), 8, 7, .68)
    c = b.renk(b.ara(boya, .36, .70), tuple(min(1, x * 1.18) for x in r), (.235, .155, .080))
    c = b.renk(b.carp(lif, .35), c, tuple(x * .55 for x in r)); c = b.renk(b.en(cat, b.carp(goz, .8)), c, (.045, .028, .016))
    nr = b.kabart(b.topla(b.topla(b.carp(lif, .22), b.carp(goz, -.6)), b.carp(cat, -1.0)), .0016, .85)
    b.bsdf('Subsurface Weight', .12); b.bsdf('Subsurface Radius', (1, .7, .4)); b.bsdf('Subsurface Scale', .006 / OLCEK)
    _bitir(b, c, 0.0, b.sayi(boya, .48, .72), nr, o, (.70, .62, .48), .55, .004)


def _ahsap(b, r, o):
    """Yıpranmış meşe: 'yer'in Z ekseni damar yönüdür. Islak hâli islak değiştirgesiyle"""
    halka = b.gurultu(b.yer((70, 42, 1.1), don=(0, 0, .3)), 1.0, 3, .55, .35)
    lif = b.gurultu(b.yer((230, 230, 5)), 1.0, 5, .65); iri = b.gurultu(b.yer((52, 52, 1.7)), 1.0, 5, .6)
    cat = b.carp(b.ara(iri, .640, .690), b.ara(lif, .30, .55))
    bud = b.ara(b.hucre(b.yer((1, 1, .42)), 5.2), .035, .10, 1, 0)
    c = b.renk(b.ara(b.topla(b.carp(halka, .75), b.carp(lif, .45)), .36, .84), tuple(q * .48 for q in r), tuple(q * 1.42 for q in r))
    c = b.renk(b.ara(iri, .42, .68), c, tuple(q * .62 for q in r))
    c = b.renk(b.carp(b.ara(b.gurultu(b.yer(), 4.5, 5, .6), .42, .70), .62), c, (.215, .190, .160))         # güneş ağartması
    c = b.renk(b.carp(bud, .75), c, tuple(q * .22 for q in r)); c = b.renk(cat, c, (.012, .008, .005))
    nr = b.kabart(b.topla(b.topla(b.carp(lif, .42), b.carp(halka, .35)), b.carp(cat, -1.6)), .0032, .9)
    _bitir(b, c, 0.0, b.sayi(lif, .64, .88), nr, o, tuple(min(1, q * 2.0 + .06) for q in r), 1.0, .007)


def _tas_yuzu(b, r, on=0.0):
    """Taş yüzeyi: (renk, yükseklik). on: taştan taşa değişen 0..1 sayı (ton farkı)"""
    a, i, t = b.gurultu(b.yer(), 6.5, 9, .66), b.gurultu(b.yer(), 46, 8, .72), b.hucre(b.yer(), 130)
    cuk = b.carp(b.ara(t, .10, .32, 1, 0), b.ara(b.gurultu(b.yer(kay=(4, 2, 0)), 21, 3), .52, .64))
    c = b.renk(b.ara(a, .30, .72), tuple(x * .58 for x in r), tuple(x * 1.38 for x in r))
    c = b.renk(b.carp(b.ara(i, .45, .75), .5), c, tuple(x * .52 for x in r))
    c = b.renk(b.carp(on, .60), c, (r[0] * .72, r[1] * .62, r[2] * .50)); c = b.acik(c, b.sayi(on, 1.18, .80)); c = b.renk(b.carp(cuk, .32), c, tuple(x * .35 for x in r))
    return c, b.topla(b.topla(b.carp(a, .9), b.carp(i, .55)), b.carp(cuk, -.35))


def _yosun(b, c, pr, kuvvet):
    """Yukarı bakan ve kuytu yüzeyde yosun, liken lekesi"""
    g = b.n('ShaderNodeNewGeometry'); z = b.xyz(g.outputs['Normal'])[2]
    y = b.carp(b.ara(b.topla(b.carp(b.ara(z, .15, .9), .30), b.gurultu(b.yer(), 5.5, 7, .7)), .68, .86), kuvvet)
    lik = b.carp(b.ara(b.gurultu(b.yer(kay=(9, 3, 1)), 27, 5, .6), .66, .70), .55 * kuvvet)
    c = b.renk(y, c, b.renk(b.gurultu(b.yer(), 90, 3), (.028, .040, .012), (.085, .100, .032)))
    return b.renk(lik, c, (.33, .33, .26)), b.sayi(y, pr, .95), y


def _kesme_tas(b, r, o):
    """Kesme taş örgü. derz=0: tek taş yüzü (taşlar modellenmişse)"""
    if o.get('derz', 1):
        u, v = b.uv()
        dal = b.gurultu(b.yer(), 7, 4)
        fx, fy, sx, sy = b.tugla(b.topla(u, b.carp(b.cikar(dal, .5), .022)), b.topla(v, b.carp(b.cikar(b.gurultu(b.yer(kay=(5, 0, 0)), 7, 4), .5), .018)), .46, .235, .5)
        dx, dy = b.carp(b.cikar(.5, b.h('ABSOLUTE', b.cikar(fx, .5))), .46), b.carp(b.cikar(.5, b.h('ABSOLUTE', b.cikar(fy, .5))), .235)
        ds = b.h('MINIMUM', dx, dy); on = b.rast(sx, sy); ic = b.ara(ds, .006, .026)
        c, yz = _tas_yuzu(b, r, on)
        har, hy = b.renk(b.gurultu(b.yer(), 70, 5, .7), (.105, .092, .072), (.235, .212, .175)), b.gurultu(b.yer(), 75, 4, .7)
        c = b.renk(ic, har, c)
        yuk = b.topla(b.carp(ic, b.topla(1.0, b.carp(on, .45))), b.sayi(ic, b.carp(hy, .22), b.carp(yz, .42)))
        nr = b.kabart(yuk, .014, .9)
    else:
        c, yz = _tas_yuzu(b, r, b.rast(o['tohum'])); nr = b.kabart(yz, .0105, .9)
    c, pr, _ = _yosun(b, c, b.sayi(yz, .92, .74), .8)
    _bitir(b, c, 0.0, pr, nr, o, tuple(min(1, x * 1.75) for x in r), .95, .012)


def _moloz_tas(b, r, o):
    """Moloz taş duvar: düzensiz yuvarlak taşlar, kalın harç"""
    v3 = b.yer(1, (o['tohum'], 0, 0))
    boz = b.gurultu(v3, 6, 4)
    s = b.n('ShaderNodeVectorMath', operation='ADD'); b.koy(s.inputs[0], v3); b.koy(s.inputs[1], b.birlestir(b.carp(boz, .06), b.carp(boz, -.05), b.carp(boz, .05)))
    es = b._esle(s.outputs[0], (1, 1, 1.45), (0, 0, 0), (0, 0, 0))
    ds, idr = b.hucre(es, 5.6, 'DISTANCE_TO_EDGE'), b.hucre(es, 5.6, 'F1', 'Color')
    on = b.xyz(idr)[0]; ic = b.ara(ds, .035, .115); ic2 = b.kis(b.carp(ds, 2.9)); sis = b.h('SQRT', b.kis(b.cikar(1.0, b.carp(b.ters(ic2), b.ters(ic2)))))
    c, yz = _tas_yuzu(b, r, on)
    c = b.renk(b.carp(b.xyz(idr)[1], .35), c, (.16, .105, .068))
    har = b.renk(b.gurultu(b.yer(), 60, 5, .7), (.100, .088, .068), (.225, .200, .160)); c = b.renk(ic, har, c)
    nr = b.kabart(b.topla(b.carp(ic, b.topla(.35, sis)), b.sayi(ic, b.carp(b.gurultu(b.yer(), 60, 4, .7), .14), b.carp(yz, .30))), .040, .85)
    c, pr, _ = _yosun(b, c, .86, .9)
    _bitir(b, c, 0.0, pr, nr, o, tuple(min(1, x * 1.7) for x in r), .95, .012)


def _arduvaz(b, r, o):
    """Arduvaz kiremit: üst üste binen sıralar, yapraklı yüzey, kırık alt kenar. derz=0: tek kiremit"""
    kat = b.gurultu(b.yer((3, 3, 15)), 3.0, 7, .68, .5)
    if o.get('derz', 1):
        u, v = b.uv(); boy = .165
        fx, fy, sx, sy = b.tugla(u, b.topla(v, b.carp(b.cikar(b.gurultu(b.yer(), 26, 3), .5), .016)), .155, boy, .5)
        on = b.rast(sx, sy); on2 = b.rast(sx, sy, 3.0)
        ara = b.ara(b.cikar(.5, b.h('ABSOLUTE', b.cikar(fx, .5))), .008, .030)
        yuk = b.topla(b.carp(b.topla(b.cikar(1.0, fy), b.carp(on, .32)), ara), b.carp(kat, .20))
        golge = b.ara(fy, .80, 1.0, 0, 1)
    else:
        on, on2, ara, yuk, golge = b.rast(o['tohum']), b.rast(o['tohum'], 2.0), 1.0, b.carp(kat, .35), 0.0
    c = b.renk(on, tuple(x * .55 for x in r), tuple(x * 1.65 for x in r)); c = b.renk(b.carp(b.ara(on2, .72, .95), .55), c, (.098, .070, .062))
    c = b.renk(b.carp(b.ara(kat, .5, .72), .40), c, tuple(x * 2.0 for x in r)); c = b.renk(b.topla(b.carp(golge, .75), b.carp(b.ters(ara), .8)), c, (.006, .006, .008))
    nr = b.kabart(yuk, .017, .9)
    c, pr, _ = _yosun(b, c, b.sayi(kat, .42, .70), .45)
    _bitir(b, c, 0.0, pr, nr, o, tuple(min(1, x * 2.4) for x in r), .75, .006)


def _camur(b, r, o):
    """Çamur: ezilmiş toprak, çakıl; islak yükseldikçe çukurlarda su birikir"""
    a, i = b.gurultu(b.yer(), 4.2, 8, .64, .4), b.gurultu(b.yer(), 32, 8, .70)
    tas = b.hucre(b.yer(), 24); tm = b.carp(b.ara(tas, .20, .27, 1, 0), b.ara(b.hucre(b.yer(), 24, 'F1', 'Color'), .60, .66), o.get('cakil', 1.0))          # cakil=0: temiz kum
    sap = b.ara(b.gurultu(b.yer((120, 5, 40), don=(0, 0, .7)), 1.0, 4, .7), .68, .73)
    c = b.renk(b.ara(a, .3, .7), tuple(x * .55 for x in r), tuple(x * 1.75 for x in r)); c = b.renk(b.carp(i, .45), c, tuple(x * .45 for x in r))
    c = b.renk(tm, c, b.renk(i, (.10, .092, .080), (.24, .22, .19))); c = b.renk(b.carp(sap, .5), c, (.22, .165, .085))
    yuk = b.topla(b.topla(a, b.carp(i, .42)), b.carp(tm, .30))
    w = o['islak']
    su = b.ters(b.ara(b.xyz(b.yer())[2], *o['su'])) if o.get('su') else b.ara(a, .40 + .16 * w, .35 + .16 * w)     # su: (dolu, kuru) yükseklikler, m
    su = b.carp(su, 1.0 if w > .02 else 0.0)
    nem = b.kis(b.carp(b.topla(b.ters(a), .45), w))
    c = b.acik(c, b.sayi(nem, 1.0, .40)); c = b.renk(su, c, (.014, .011, .008))
    n0 = b.kabart(yuk, .040, .9)
    dz = b.n('ShaderNodeNewGeometry')
    nv = b.n('ShaderNodeMix', data_type='VECTOR'); g = {q.identifier: q for q in nv.inputs}
    b.koy(g['Factor_Float'], su); b.koy(g['A_Vector'], n0); b.koy(g['B_Vector'], dz.outputs['Normal'])
    nr = next(q for q in nv.outputs if q.identifier == 'Result_Vector')
    _bitir(b, c, 0.0, b.sayi(su, b.sayi(nem, .93, .34), .035), nr, {**o, 'islak': 0, 'asinma': 0, 'kir': 0}, r, 1.0)


def _kan(b, r, o):
    """Kan: kalın yerde koyu, kenarda parlak kırmızı; kurudukça kahverengi, mat ve çatlak"""
    k = o['kan_kuru']
    a = b.gurultu(b.yer(), 5.5, 6, .6, .3); ince = b.gurultu(b.yer(), 40, 5, .65)
    cat = b.carp(b.ara(b.hucre(b.yer(), 46, 'DISTANCE_TO_EDGE'), .0, .055, 1, 0), max(0.0, k - .55) / .45)          # çatlak yalnız kurumuş kanda
    taze = b.renk(b.ara(a, .35, .65), tuple(x * 1.5 for x in r), tuple(x * .42 for x in r)); eski = b.renk(ince, (.020, .0045, .0030), (.066, .013, .0075))
    c = b.renk(k, taze, eski); c = b.renk(cat, c, (.095, .040, .022))
    nr = b.kabart(b.topla(b.topla(a, b.carp(ince, .05 + .5 * k)), b.carp(cat, -.6)), .008, .55 + .3 * k)
    b.bsdf('Coat Weight', .85 * (1 - k)); b.bsdf('Coat Roughness', .05)
    b.bsdf('Base Color', c); b.bsdf('Metallic', 0.0); b.bsdf('Normal', nr); b.bsdf('Roughness', b.sayi(b.carp(ince, .6), .10 + .52 * k, .22 + .60 * k))


# --- yardımcı üçü (listedeki 14'ün dışında): boyalı yüzey, pirinç süs, ocak demiri
def _boya(b, r, o):
    """Kalkan ve sancak boyası. renk_ozn: rengi bu köşe rengi katmanından al"""
    c = b.n('ShaderNodeAttribute', attribute_name=o['renk_ozn']).outputs['Color'] if o.get('renk_ozn') else b.renk(0.0, r, r)
    f = b.gurultu(b.yer((9, 9, 70)), 1.0, 4, .6); a = b.gurultu(b.yer(), 6, 6, .65)
    c = b.acik(c, b.sayi(a, .62, 1.30)); cat = b.carp(b.ara(b.hucre(b.yer((1, 1, .4)), 30, 'DISTANCE_TO_EDGE'), 0, .035, 1, 0), b.ara(a, .46, .60))
    c = b.renk(b.carp(cat, .7), c, (.03, .02, .014))
    nr = b.kabart(b.topla(b.carp(f, .5), b.carp(cat, -.5)), .0014, .8)
    _bitir(b, c, 0.0, b.sayi(f, .46, .66), nr, o, (.24, .155, .085), .55, .007, .82)


def _pirinc(b, r, o):
    d = b.gurultu(b.yer(), 26, 5, .6)
    c = b.renk(d, tuple(x * .55 for x in r), r)
    _bitir(b, c, 1.0, b.sayi(d, .44, .20), b.kabart(d, .0016, .6), o, (.80, .60, .27), 0, .0025, .16, 1.0)


def _demir(b, r, o):
    d = b.gurultu(b.yer(), 60, 6, .7); p = b.ara(b.gurultu(b.yer(), 12, 7, .7), .50, .68)
    c = b.renk(b.carp(p, .8), r, (.115, .043, .016))
    _bitir(b, c, b.sayi(p, .95, .1), b.sayi(p, .48, .85), b.kabart(d, .0026, .8), o, (.30, .29, .28), .2, .003, .34, 1.0)


KUR = {k: globals()['_' + k] for k in RENK}
ON_DORT = ['celik', 'celik_dovme', 'zincir', 'deri', 'kapitone', 'yun', 'ten', 'kemik', 'ahsap', 'kesme_tas', 'moloz_tas', 'arduvaz', 'camur', 'kan']
VARSAYILAN = dict(kir=.15, asinma=.25, islak=0.0, kan=0.0, kan_kuru=0.0, tohum=0)
_hazir = {}


def malzeme(ad, renk=None, **ayar):
    """Hazır malzeme. Aynı ad ve ayar ikinci kez istenirse kurulmuş olan döner."""
    if ad not in KUR:
        raise ValueError(f'bilinmeyen malzeme: {ad} (var olanlar: {", ".join(KUR)})')
    o = {**VARSAYILAN, **ayar}
    anahtar = (ad, renk, OLCEK, tuple(sorted(o.items())))
    m = _hazir.get(anahtar)
    try:
        if m is not None and m.name: return m
    except ReferenceError:
        pass
    b = Dugum(f'KI_{ad}')
    KUR[ad](b, tuple(renk or RENK[ad]), o)
    _hazir[anahtar] = b.m
    return b.m


# ================================================================ ölçü katmanları
def olcu(ob, uv=None, eksen=None):
    """'yer' özniteliği ve 'metre' UV katmanı (yoksa). uv: köşe başına (u, v) metre; verilmezse yüzün baktığı eksenden düz izdüşüm.
    eksen: damar yönü (nesne ekseni 0, 1, 2); verilirse o eksen 'yer'in Z'si olur (ahşap)."""
    me = ob.data
    P = np.empty(len(me.vertices) * 3, np.float32); me.vertices.foreach_get('co', P)
    P = P.reshape(-1, 3) * np.array(ob.scale, np.float32) * OLCEK
    if 'yer' not in me.attributes:
        Y = P if eksen in (None, 2) else P[:, [(eksen + 1) % 3, (eksen + 2) % 3, eksen]]
        no = zlib.crc32(ob.name.encode())                # eş parçalar aynı deseni taşımasın; her çalıştırmada aynı sonuç
        Y = Y + np.array([(no % 97) * .37, (no // 97 % 89) * .23, 0], np.float32)
        me.attributes.new('yer', 'FLOAT_VECTOR', 'POINT').data.foreach_set('vector', Y.astype(np.float32).ravel())
    if 'metre' not in me.uv_layers:
        lv = np.empty(len(me.loops), np.int32); me.loops.foreach_get('vertex_index', lv)
        if uv is not None:
            U = np.asarray(uv, np.float32)[lv]
        else:
            n = len(me.polygons)
            N = np.empty(n * 3, np.float32); me.polygons.foreach_get('normal', N); N = np.abs(N.reshape(-1, 3))
            tot = np.empty(n, np.int32); me.polygons.foreach_get('loop_total', tot)
            e = np.repeat(N.argmax(1), tot); Q = P[lv]
            U = np.where((e == 0)[:, None], Q[:, [1, 2]], np.where((e == 1)[:, None], Q[:, [0, 2]], Q[:, [0, 1]]))
        me.uv_layers.new(name='metre').data.foreach_set('uv', U.astype(np.float32).ravel())
    return ob


def giydir(ob, ad, renk=None, uv=None, eksen=None, **ayar):
    """Tek satırda: ölçü katmanları + malzeme + atama"""
    olcu(ob, uv, eksen)
    ob.data.materials.clear()
    ob.data.materials.append(malzeme(ad, renk, **ayar))
    ob['ki_malzeme'] = json.dumps([ad, renk, ayar])
    return ob


def ayarla(nesneler, **degis):
    """Giydirilmiş nesnelerin değiştirgelerini toptan değiştirir: ayarla(kol.all_objects, islak=.8). Nesnenin kendi kan/kir ayarı korunur."""
    for ob in nesneler:
        if ob.type != 'MESH' or 'ki_malzeme' not in ob: continue
        ad, renk, ayar = json.loads(ob['ki_malzeme'])
        ayar = {k: tuple(v) if isinstance(v, list) else v for k, v in ayar.items()}
        ob.data.materials[0] = malzeme(ad, tuple(renk) if renk else None, **{**ayar, **degis})
